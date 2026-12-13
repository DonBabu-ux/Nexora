import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';
import {parseCidr, validatePeerPayload} from '../validators/gateway.validator.js';

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

/**
 * Pure reconciliation planner: desired DB state vs actual WireGuard state.
 * Kept side-effect free so every mismatch branch is unit-testable without a DB.
 *
 * desired:  assignments that SHOULD exist on the gateway
 *           (PENDING/PROVISIONING/ACTIVE/UNKNOWN)
 * revoking: assignments being removed (REVOKING)
 * revoked:  assignments already REVOKED (present peer = DB/agent mismatch)
 * actual:   [{publicKey, allowedIps:[...]}] as reported by the agent
 */
export function planReconciliation({desired = [], revoking = [], revoked = [], actual = []}) {
  const actualByKey = new Map();
  for (const p of actual) {
    if (p && p.publicKey) actualByKey.set(p.publicKey, (p.allowedIps || []).map(String));
  }

  const promote = [];
  const reprovision = [];
  for (const d of desired) {
    const reported = actualByKey.get(d.publicKey);
    const present = !!reported;
    const addressMatches = present && reported.includes(String(d.tunnelAddress));
    if (d.status === 'UNKNOWN' && present && addressMatches) {
      promote.push(d.id);
    } else if (d.status === 'ACTIVE' && (!present || !addressMatches)) {
      reprovision.push(d.id);
    }
    // PENDING/PROVISIONING: an operation is already queued or dispatched;
    // the ack path (not sync) is authoritative for those.
  }

  const ensureRevoke = [];
  for (const r of [...revoking, ...revoked]) {
    if (actualByKey.has(r.publicKey)) ensureRevoke.push(r.id);
  }

  const knownKeys = new Set([
    ...desired.map((d) => d.publicKey),
    ...revoking.map((r) => r.publicKey),
    ...revoked.map((r) => r.publicKey),
  ]);
  const unknownPeers = [...actualByKey.keys()].filter((k) => !knownKeys.has(k));

  return {promote, reprovision, ensureRevoke, unknownPeers};
}

async function insertOperation(conn, {serverId, assignmentId, type, payload, ttlSeconds}) {
  const operationId = newId();
  await conn.query(
    `INSERT INTO gateway_operations (id, server_id, assignment_id, type, contract_version, status, payload_json, expires_at)
     VALUES (?, ?, ?, ?, '1', 'PENDING', ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [operationId, serverId, assignmentId || null, type, JSON.stringify(payload), ttlSeconds],
  );
  return operationId;
}

async function hasOpenOperation(conn, assignmentId, type) {
  const [rows] = await conn.query(
    `SELECT 1 AS ok FROM gateway_operations
     WHERE assignment_id = ? AND type = ? AND status IN ('PENDING','DISPATCHED') LIMIT 1`,
    [assignmentId, type],
  );
  return rows.length > 0;
}

export async function registerGateway({serverId, agentVersion, wgInterface, addressPoolCidr}, poolOverride) {
  const pool = poolOverride || getPool();
  if (addressPoolCidr !== undefined) {
    const parsed = parseCidr(addressPoolCidr);
    if (!parsed || parsed.prefix < 16 || parsed.prefix > 30) {
      throw fail(400, 'INVALID_ADDRESS_POOL', 'addressPoolCidr must be an IPv4 CIDR with prefix /16../30');
    }
  }
  const [result] = await pool.query(
    `UPDATE vpn_servers
     SET agent_version = ?, wg_interface = ?,
         address_pool_cidr = COALESCE(?, address_pool_cidr),
         agent_status = 'online', last_agent_seen_at = NOW(), updated_at = NOW()
     WHERE id = ?`,
    [agentVersion, wgInterface, addressPoolCidr ?? null, serverId],
  );
  if (!result.affectedRows) throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway server not found');
  const [rows] = await pool.query('SELECT wg_interface, address_pool_cidr FROM vpn_servers WHERE id = ? LIMIT 1', [serverId]);
  return {
    gatewayId: serverId,
    contractVersion: '1',
    wgInterface: rows[0]?.wg_interface || wgInterface,
    addressPoolCidr: rows[0]?.address_pool_cidr || addressPoolCidr || '10.66.0.0/24',
  };
}

export async function recordHeartbeat({serverId, agentVersion, wgInterface, interfaceUp, peerCount, metrics, exits}, poolOverride) {
  const pool = poolOverride || getPool();
  await pool.query(
    `INSERT INTO gateway_agent_heartbeats (id, server_id, agent_version, wg_interface, interface_up, peer_count)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [newId(), serverId, agentVersion, wgInterface, interfaceUp ? 1 : 0, peerCount || 0],
  );
  await pool.query(
    `UPDATE vpn_servers SET agent_version = COALESCE(?, agent_version), agent_status = ?, last_agent_seen_at = NOW(), updated_at = NOW()
     WHERE id = ?`,
    [agentVersion || null, interfaceUp ? 'online' : 'unknown', serverId],
  );
  if (metrics && (metrics.cpuPct !== undefined || metrics.memPct !== undefined || metrics.latencyMs !== undefined)) {
    await pool.query(
      `INSERT INTO vpn_server_health (server_id, status, cpu_pct, mem_pct, active_sessions, latency_ms, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [serverId, interfaceUp ? 'healthy' : 'degraded', metrics.cpuPct ?? null, metrics.memPct ?? null, peerCount || 0, metrics.latencyMs ?? null],
    );
  }
  if (Array.isArray(exits) && exits.length) {
    try {
      const {reportExitsFromAgent} = await import('./gatewayExits.service.js');
      await reportExitsFromAgent(serverId, exits, pool);
    } catch (e) {
      if (!e || !['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR'].includes(e.code)) throw e;
    }
  }
  return {ok: true, serverId};
}

/**
 * Applies the agent's actual peer list against desired DB state and queues
 * repair operations. Unknown peers are recorded in the sync run summary but
 * never auto-removed.
 */
export async function applySyncReport({serverId, wgInterface, peers}, poolOverride) {
  const pool = poolOverride || getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [serverRows] = await conn.query(
      'SELECT wg_interface, address_pool_cidr FROM vpn_servers WHERE id = ? LIMIT 1 FOR UPDATE',
      [serverId],
    );
    const server = serverRows[0];
    if (!server) throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway server not found');
    const serverIface = server.wg_interface || 'wg0';
    if (wgInterface && wgInterface !== serverIface) {
      throw fail(400, 'INTERFACE_MISMATCH', `Sync reported interface ${wgInterface}, gateway is configured for ${serverIface}`);
    }

    const [aRows] = await conn.query(
      `SELECT a.*, d.status AS device_status
       FROM gateway_peer_assignments a
       JOIN vpn_devices d ON d.id = a.device_id
       WHERE a.server_id = ? FOR UPDATE`,
      [serverId],
    );
    // Assignments whose device has been revoked are never desired state,
    // even if a pre-M3 revocation never queued a peer removal for them.
    // The planner is camelCase; DB rows are snake_case — normalize here.
    const toPlanRow = (a) => ({id: a.id, publicKey: a.public_key, tunnelAddress: a.tunnel_address, status: a.status});
    const desired = aRows.filter(
      (a) => ['PENDING', 'PROVISIONING', 'ACTIVE', 'UNKNOWN'].includes(a.status) && a.device_status === 'active',
    ).map(toPlanRow);
    const revoking = aRows.filter((a) => (a.status === 'REVOKING' || a.device_status !== 'active') && a.status !== 'REVOKED').map(toPlanRow);
    const revoked = aRows.filter((a) => a.status === 'REVOKED').map(toPlanRow);
    const byId = new Map(aRows.map((a) => [a.id, a]));

    const plan = planReconciliation({desired, revoking, revoked, actual: peers});
    let repairsQueued = 0;

    for (const id of plan.promote) {
      await conn.query(
        `UPDATE gateway_peer_assignments SET status = 'ACTIVE', last_error = NULL WHERE id = ?`,
        [id],
      );
    }

    for (const id of plan.reprovision) {
      const a = byId.get(id);
      await conn.query(
        `UPDATE gateway_peer_assignments SET status = 'PROVISIONING' WHERE id = ?`,
        [id],
      );
      if (!(await hasOpenOperation(conn, id, 'PROVISION_PEER'))) {
        const payload = validatePeerPayload(
          {publicKey: a.public_key, tunnelAddress: a.tunnel_address, wgInterface: serverIface},
          {addressPoolCidr: server.address_pool_cidr || '10.66.0.0/24', wgInterface: serverIface},
        );
        await insertOperation(conn, {serverId, assignmentId: id, type: 'PROVISION_PEER', payload, ttlSeconds: 600});
        repairsQueued++;
      }
    }

    for (const id of plan.ensureRevoke) {
      const a = byId.get(id);
      if (a.status === 'REVOKED') {
        await conn.query(
          `UPDATE gateway_peer_assignments SET status = 'REVOKING' WHERE id = ?`,
          [id],
        );
      }
      if (!(await hasOpenOperation(conn, id, 'REVOKE_PEER'))) {
        const payload = validatePeerPayload(
          {publicKey: a.public_key, tunnelAddress: a.tunnel_address, wgInterface: serverIface},
          {addressPoolCidr: server.address_pool_cidr || '10.66.0.0/24', wgInterface: serverIface},
        );
        await insertOperation(conn, {serverId, assignmentId: id, type: 'REVOKE_PEER', payload, ttlSeconds: 600});
        repairsQueued++;
      }
    }

    const syncRunId = newId();
    await conn.query(
      `INSERT INTO gateway_sync_runs (id, server_id, wg_interface, peers_reported, peers_desired, repairs_queued, unknown_peers, summary_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [syncRunId, serverId, serverIface, peers.length, desired.length, repairsQueued, plan.unknownPeers.length,
       JSON.stringify({
         promoted: plan.promote,
         reprovisionQueued: plan.reprovision,
         revokeEnsured: plan.ensureRevoke,
         unknownPeerPublicKeys: plan.unknownPeers,
       })],
    );
    await conn.query(
      'UPDATE vpn_servers SET last_agent_seen_at = NOW(), agent_status = \'online\', updated_at = NOW() WHERE id = ?',
      [serverId],
    );
    // RouteShift Phase 4: a successful signed sync (interface already matched
    // above) completes technical verification for a pending private gateway.
    try {
      await conn.query(
        `UPDATE vpn_servers SET registration_status = 'verified', verified_at = NOW()
         WHERE id = ? AND ownership_type = 'private' AND registration_status = 'pending_verification'`,
        [serverId],
      );
    } catch (e) {
      if (!e || !['ER_BAD_FIELD_ERROR'].includes(e.code)) throw e;
    }
    await conn.commit();
    return {
      syncRunId,
      peersReported: peers.length,
      peersDesired: desired.length,
      repairsQueued,
      unknownPeers: plan.unknownPeers.length,
      plan,
    };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function reportStatus(report, poolOverride) {
  const pool = poolOverride || getPool();
  const heartbeat = await recordHeartbeat(report, pool);
  let sync = null;
  if (Array.isArray(report.peers)) {
    sync = await applySyncReport({serverId: report.serverId, wgInterface: report.wgInterface, peers: report.peers}, pool);
  }
  return {heartbeat, sync};
}
