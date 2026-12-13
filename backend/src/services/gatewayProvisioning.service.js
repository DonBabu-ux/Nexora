import {getPool} from '../config/db.js';
import {env} from '../config/env.js';
import {newId} from '../utils/ids.js';
import {sha256Hex} from '../utils/crypto.js';
import {newGatewaySecret} from '../utils/gatewaySigning.js';
import {tunnelAddressCandidates, validatePeerPayload} from '../validators/gateway.validator.js';

const NON_TERMINAL = ['PENDING', 'PROVISIONING', 'ACTIVE', 'REVOKING', 'UNKNOWN'];

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

function poolOf(override) {
  return override || getPool();
}

export function mapServerRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name ? `${row.country_code}-${row.city}` : row.id,
    hostname: row.hostname,
    publicIp: row.public_ip,
    wgPort: row.wg_port || 51820,
    status: row.status,
    capacityScore: row.capacity_score,
    wgPublicKey: row.wg_public_key || null,
    countryCode: row.country_code || null,
    city: row.city || null,
    wgInterface: row.wg_interface || 'wg0',
    addressPoolCidr: row.address_pool_cidr || '10.66.0.0/24',
    agentVersion: row.agent_version || null,
    agentStatus: row.agent_status || 'unknown',
    lastAgentSeenAt: row.last_agent_seen_at || null,
    ownershipType: row.ownership_type || 'managed',
    ownerUserId: row.owner_user_id || null,
    visibility: row.visibility || 'public',
    displayName: row.display_name || null,
    registrationStatus: row.registration_status || 'verified',
    verifiedAt: row.verified_at || null,
    role: row.role || 'both',
    linkWgPublicKey: row.link_wg_public_key || null,
    linkEndpoint: row.link_endpoint || null,
    linkWgInterface: row.link_wg_interface || null,
    locationId: row.location_id || null,
  };
}

export async function getServerById(serverId, poolOverride) {
  const pool = poolOf(poolOverride);
  const [rows] = await pool.query(
    `SELECT s.*, sl.country_code, sl.city FROM vpn_servers s
     LEFT JOIN vpn_server_locations sl ON sl.id = s.location_id
     WHERE s.id = ? LIMIT 1`,
    [serverId],
  );
  return mapServerRow(rows[0]);
}

export function isGatewayAgentEligible(server, now = new Date()) {
  if (!server || !server.wgPublicKey) return false;
  if (!server.lastAgentSeenAt) return false;
  const seen = new Date(server.lastAgentSeenAt).getTime();
  if (!Number.isFinite(seen)) return false;
  const ageSeconds = (now.getTime() - seen) / 1000;
  return ageSeconds >= 0 && ageSeconds <= env.gateway.heartbeatMaxAgeSeconds;
}

export async function hasActiveGatewayCredential(serverId, poolOverride) {
  const pool = poolOf(poolOverride);
  const [rows] = await pool.query(
    `SELECT 1 AS ok FROM gateway_agent_credentials
     WHERE server_id = ? AND status = 'active' AND revoked_at IS NULL LIMIT 1`,
    [serverId],
  );
  return rows.length > 0;
}

// ---------- Credentials (admin-managed; secret shown once, hash stored) ----------

export async function createGatewayCredential({serverId, label}, poolOverride) {
  const pool = poolOf(poolOverride);
  const server = await getServerById(serverId, pool);
  if (!server) throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway server not found');
  const secret = newGatewaySecret();
  const id = newId();
  await pool.query(
    `INSERT INTO gateway_agent_credentials (id, server_id, label, secret_hash, status)
     VALUES (?, ?, ?, ?, 'active')`,
    [id, serverId, label || null, sha256Hex(secret)],
  );
  // The raw secret is returned exactly once here and must be placed in the
  // agent's environment (GATEWAY_SECRET). It is never stored or logged.
  return {credential: {id, serverId, label: label || null, status: 'active'}, secret};
}

export async function listGatewayCredentials(serverId, poolOverride) {
  const pool = poolOf(poolOverride);
  const [rows] = await pool.query(
    `SELECT id, server_id, label, status, created_at, revoked_at, last_used_at
     FROM gateway_agent_credentials WHERE server_id = ? ORDER BY created_at DESC`,
    [serverId],
  );
  return rows;
}

export async function revokeGatewayCredential({serverId, credentialId}, poolOverride) {
  const pool = poolOf(poolOverride);
  const [result] = await pool.query(
    `UPDATE gateway_agent_credentials SET status = 'revoked', revoked_at = NOW()
     WHERE id = ? AND server_id = ? AND status = 'active'`,
    [credentialId, serverId],
  );
  if (!result.affectedRows) throw fail(404, 'CREDENTIAL_NOT_FOUND', 'Active credential not found for this gateway');
  return {id: credentialId, serverId, status: 'revoked'};
}

// ---------- Assignment / operation primitives (call within a transaction) ----------

export async function insertOperation(conn, {serverId, assignmentId, type, payload}) {
  const operationId = newId();
  await conn.query(
    `INSERT INTO gateway_operations (id, server_id, assignment_id, type, contract_version, status, payload_json, expires_at)
     VALUES (?, ?, ?, ?, '1', 'PENDING', ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [operationId, serverId, assignmentId || null, type, JSON.stringify(payload), env.gateway.operationTtlSeconds],
  );
  return operationId;
}

async function insertAssignmentWithProvision(conn, {userId, deviceId, publicKey, server, exitId = null}) {
  // Optimistic scan WITHOUT FOR UPDATE: locking the server's assignment
  // index range here gap-locks concurrent allocations into deadlocks.
  // Correctness comes from the generated unique address/key slots plus the
  // caller's bounded retry on ER_DUP_ENTRY/deadlock (createProvisionRequest).
  const usedRows = await conn.query(
    `SELECT tunnel_address FROM gateway_peer_assignments
     WHERE server_id = ? AND status IN (${NON_TERMINAL.map(() => '?').join(',')})`,
    [server.id, ...NON_TERMINAL],
  );
  const used = new Set((usedRows[0] || []).map((r) => String(r.tunnel_address).replace(/\/32$/, '')));
  const candidates = tunnelAddressCandidates(server.addressPoolCidr || '10.66.0.0/24');
  const tunnelIp = candidates.find((ip) => !used.has(ip));
  if (!tunnelIp) throw fail(503, 'NO_FREE_TUNNEL_ADDRESS', 'No free tunnel addresses remain in this gateway address pool');

  const payload = validatePeerPayload(
    {publicKey, tunnelAddress: `${tunnelIp}/32`, wgInterface: server.wgInterface || 'wg0', ...(exitId ? {exitId} : {})},
    {addressPoolCidr: server.addressPoolCidr || '10.66.0.0/24', wgInterface: server.wgInterface || 'wg0'},
  );
  const assignmentId = newId();
  // Assignment must exist before its operation (FK gateway_operations.assignment_id).
  if (exitId) {
    await conn.query(
      `INSERT INTO gateway_peer_assignments (id, user_id, device_id, server_id, public_key, tunnel_address, status, operation_id, exit_id)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', NULL, ?)`,
      [assignmentId, userId, deviceId, server.id, publicKey, payload.tunnelAddress, exitId],
    );
  } else {
    await conn.query(
      `INSERT INTO gateway_peer_assignments (id, user_id, device_id, server_id, public_key, tunnel_address, status, operation_id)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', NULL)`,
      [assignmentId, userId, deviceId, server.id, publicKey, payload.tunnelAddress],
    );
  }
  const operationId = await insertOperation(conn, {
    serverId: server.id, assignmentId, type: 'PROVISION_PEER', payload,
  });
  await conn.query(
    'UPDATE gateway_peer_assignments SET operation_id = ? WHERE id = ?',
    [operationId, assignmentId],
  );
  return {
    assignment: {
      id: assignmentId, status: 'PENDING', serverId: server.id,
      publicKey, tunnelAddress: payload.tunnelAddress, operationId,
    },
  };
}

async function selectNonTerminalAssignment(conn, deviceId) {
  const [rows] = await conn.query(
    `SELECT * FROM gateway_peer_assignments
     WHERE device_id = ? AND status IN (${NON_TERMINAL.map(() => '?').join(',')})
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
    [deviceId, ...NON_TERMINAL],
  );
  return rows[0] || null;
}

export async function findNonTerminalAssignmentForDevice(deviceId, poolOverride) {
  const pool = poolOf(poolOverride);
  const [rows] = await pool.query(
    `SELECT * FROM gateway_peer_assignments
     WHERE device_id = ? AND status IN (${NON_TERMINAL.map(() => '?').join(',')})
     ORDER BY created_at DESC LIMIT 1`,
    [deviceId, ...NON_TERMINAL],
  );
  return rows[0] || null;
}

async function hasOpenOperation(conn, assignmentId, type) {
  const [rows] = await conn.query(
    `SELECT 1 AS ok FROM gateway_operations
     WHERE assignment_id = ? AND type = ? AND status IN ('PENDING','DISPATCHED') LIMIT 1`,
    [assignmentId, type],
  );
  return rows.length > 0;
}

async function serverWgInterface(conn, serverId) {
  const [rows] = await conn.query('SELECT wg_interface, address_pool_cidr FROM vpn_servers WHERE id = ? LIMIT 1', [serverId]);
  return {
    wgInterface: rows[0]?.wg_interface || 'wg0',
    addressPoolCidr: rows[0]?.address_pool_cidr || '10.66.0.0/24',
  };
}

async function queueRevokeOperation(conn, assignment) {
  const {wgInterface, addressPoolCidr} = await serverWgInterface(conn, assignment.server_id);
  const payload = validatePeerPayload(
    {publicKey: assignment.public_key, tunnelAddress: assignment.tunnel_address, wgInterface},
    {addressPoolCidr, wgInterface},
  );
  return insertOperation(conn, {serverId: assignment.server_id, assignmentId: assignment.id, type: 'REVOKE_PEER', payload});
}

/** Queues a revoke for one assignment if none is already open. Caller holds a transaction. */
export async function queueRevokeForAssignment(conn, assignment) {
  if (await hasOpenOperation(conn, assignment.id, 'REVOKE_PEER')) return null;
  return queueRevokeOperation(conn, assignment);
}

/**
 * Queues revocation for every non-terminal assignment of a device.
 * MUST be called inside the caller's transaction (conn). Idempotent:
 * assignments already REVOKING keep their existing queued revoke operation.
 * Undispatched PROVISION_PEER operations are failed in place (never pulled).
 */
export async function queueRevocationsForDevice(conn, {deviceId, exceptAssignmentId = null}) {
  const [rows] = await conn.query(
    `SELECT * FROM gateway_peer_assignments
     WHERE device_id = ? AND status IN ('PENDING','PROVISIONING','ACTIVE','UNKNOWN','REVOKING')
     FOR UPDATE`,
    [deviceId],
  );
  const targets = exceptAssignmentId ? rows.filter((r) => r.id !== exceptAssignmentId) : rows;
  const operationIds = [];
  for (const assignment of targets) {
    await conn.query(
      `UPDATE gateway_operations SET status = 'FAILED', last_error = 'superseded by device revocation'
       WHERE assignment_id = ? AND type = 'PROVISION_PEER' AND status = 'PENDING'`,
      [assignment.id],
    );
    if (assignment.status !== 'REVOKING') {
      await conn.query(
        `UPDATE gateway_peer_assignments SET status = 'REVOKING', last_error = NULL WHERE id = ?`,
        [assignment.id],
      );
    }
    if (!(await hasOpenOperation(conn, assignment.id, 'REVOKE_PEER'))) {
      operationIds.push(await queueRevokeOperation(conn, assignment));
    }
  }
  return operationIds;
}

// ---------- Provisioning entry point (used by connection flow) ----------

/**
 * Creates (or reuses) the non-terminal assignment for a device on `server`
 * and queues PROVISION_PEER. Retries with backoff on generated-unique-slot
 * races and InnoDB deadlocks/lock-wait timeouts (validated concurrently
 * against real MySQL in M3.7). Returns {assignment, reused}.
 */
const RETRYABLE_CODES = new Set(['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);
export async function createProvisionRequest({userId, deviceId, publicKey, server, exitId = null, allowParallelAssignment = false}, poolOverride) {
  const pool = poolOf(poolOverride);
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const existing = await selectNonTerminalAssignment(conn, deviceId);
      if (existing && existing.public_key !== publicKey) {
        throw fail(409, 'PEER_ROTATION_IN_PROGRESS', 'This device has a peer provisioned for a different key; revoke the old device identity first');
      }
      // Reuse only same-server assignments. With allowParallelAssignment
      // (make-before-break switching), an existing assignment on another
      // server stays alive until the caller revokes it after this one is
      // ACTIVE; generated slots are per-server so both can coexist.
      const exitMatches = !exitId || !existing.exit_id || existing.exit_id === exitId;
      if (existing && (!allowParallelAssignment || existing.server_id === server.id) && exitMatches) {
        await conn.commit();
        return {assignment: existing, reused: true};
      }
      const created = await insertAssignmentWithProvision(conn, {userId, deviceId, publicKey, server, exitId});
      await conn.commit();
      return {assignment: created.assignment, reused: false};
    } catch (e) {
      await conn.rollback().catch(() => {});
      lastErr = e;
      if (e && RETRYABLE_CODES.has(e.code) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
        continue;
      }
      throw e;
    } finally {
      conn.release();
    }
  }
  throw lastErr;
}

// ---------- Agent pull / ack ----------

export async function pullNextOperation(serverId, poolOverride) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT * FROM gateway_operations
       WHERE server_id = ? AND status = 'PENDING' AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
      [serverId],
    );
    const op = rows[0];
    if (!op) {
      await conn.commit();
      return null;
    }
    await conn.query(
      `UPDATE gateway_operations SET status = 'DISPATCHED', dispatched_at = NOW(), attempts = attempts + 1 WHERE id = ?`,
      [op.id],
    );
    if (op.type === 'PROVISION_PEER' && op.assignment_id) {
      await conn.query(
        `UPDATE gateway_peer_assignments SET status = 'PROVISIONING', operation_id = ? WHERE id = ? AND status = 'PENDING'`,
        [op.id, op.assignment_id],
      );
    }
    await conn.commit();
    const payload = typeof op.payload_json === 'string' ? JSON.parse(op.payload_json) : op.payload_json;
    return {
      operationId: op.id,
      type: op.type,
      contractVersion: op.contract_version || '1',
      gatewayId: serverId,
      issuedAt: op.created_at,
      expiresAt: op.expires_at,
      payload,
    };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function handleOperationAck({serverId, operationId, result, errorCode, errorMessage}, poolOverride) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [opRows] = await conn.query('SELECT * FROM gateway_operations WHERE id = ? LIMIT 1 FOR UPDATE', [operationId]);
    const op = opRows[0];
    if (!op) throw fail(404, 'OPERATION_NOT_FOUND', 'Gateway operation not found');
    if (op.server_id !== serverId) throw fail(403, 'OPERATION_NOT_OWNED', 'Operation belongs to a different gateway');

    const loadAssignmentStatus = async () => {
      if (!op.assignment_id) return null;
      const [aRows] = await conn.query('SELECT status FROM gateway_peer_assignments WHERE id = ? LIMIT 1', [op.assignment_id]);
      return aRows[0]?.status || null;
    };

    if (op.status === 'SUCCEEDED' || op.status === 'FAILED') {
      const assignmentStatus = await loadAssignmentStatus();
      await conn.commit();
      return {duplicate: true, operationStatus: op.status, assignmentStatus};
    }

    const ackError = [errorCode, errorMessage].filter(Boolean).join(': ').slice(0, 512) || null;
    await conn.query(
      `UPDATE gateway_operations SET status = ?, acked_at = NOW(), last_error = ? WHERE id = ?`,
      [result, ackError, op.id],
    );

    // RouteShift multi-hop link operations carry no peer assignment; their
    // ack updates gateway_links directly (active once both sides ack).
    const opPayload = typeof op.payload_json === 'string' ? JSON.parse(op.payload_json || '{}') : (op.payload_json || {});
    if (op.type === 'PROVISION_PEER' && opPayload.purpose === 'multihop-link' && opPayload.linkId) {
      const [linkRows] = await conn.query('SELECT * FROM gateway_links WHERE id = ? LIMIT 1 FOR UPDATE', [opPayload.linkId]);
      const link = linkRows[0];
      if (link) {
        if (result === 'SUCCEEDED') {
          if (link.entry_server_id === serverId) await conn.query('UPDATE gateway_links SET entry_acked_at = NOW() WHERE id = ?', [link.id]);
          if (link.exit_server_id === serverId) await conn.query('UPDATE gateway_links SET exit_acked_at = NOW() WHERE id = ?', [link.id]);
          const [fresh] = await conn.query('SELECT entry_acked_at, exit_acked_at FROM gateway_links WHERE id = ? LIMIT 1', [link.id]);
          const both = fresh[0]?.entry_acked_at && fresh[0]?.exit_acked_at;
          await conn.query(
            `UPDATE gateway_links SET status = ?, last_error = ? WHERE id = ?`,
            [both ? 'active' : 'pending', both ? null : link.last_error, link.id],
          );
        } else {
          await conn.query(
            `UPDATE gateway_links SET status = 'failed', last_error = ? WHERE id = ?`,
            [ackError, link.id],
          );
        }
      }
      await conn.commit();
      return {duplicate: false, operationStatus: result, assignmentStatus: null, linkId: opPayload.linkId};
    }

    let assignmentStatus = null;
    if (op.assignment_id) {
      const [aRows] = await conn.query('SELECT * FROM gateway_peer_assignments WHERE id = ? LIMIT 1 FOR UPDATE', [op.assignment_id]);
      const assignment = aRows[0];
      if (assignment) {
        if (op.type === 'PROVISION_PEER') {
          if (result === 'SUCCEEDED') {
            if (assignment.status === 'REVOKING') {
              // Revoked while provisioning was in flight: peer now exists,
              // so queue its removal and stay REVOKING (never ACTIVE).
              if (!(await hasOpenOperation(conn, assignment.id, 'REVOKE_PEER'))) {
                await queueRevokeOperation(conn, assignment);
              }
            } else {
              await conn.query(
                `UPDATE gateway_peer_assignments SET status = 'ACTIVE', last_error = NULL WHERE id = ?`,
                [assignment.id],
              );
            }
          } else if (assignment.status === 'REVOKING') {
            await conn.query(
              `UPDATE gateway_peer_assignments SET last_error = ? WHERE id = ?`,
              [ackError, assignment.id],
            );
            if (!(await hasOpenOperation(conn, assignment.id, 'REVOKE_PEER'))) {
              await queueRevokeOperation(conn, assignment);
            }
          } else {
            await conn.query(
              `UPDATE gateway_peer_assignments SET status = 'FAILED', last_error = ? WHERE id = ?`,
              [ackError, assignment.id],
            );
          }
        } else if (op.type === 'REVOKE_PEER') {
          if (result === 'SUCCEEDED') {
            await conn.query(
              `UPDATE gateway_peer_assignments SET status = 'REVOKED', last_error = NULL WHERE id = ?`,
              [assignment.id],
            );
          } else {
            await conn.query(
              `UPDATE gateway_peer_assignments SET status = 'REVOKING', last_error = ? WHERE id = ?`,
              [ackError, assignment.id],
            );
          }
        }
        assignmentStatus = (await conn.query('SELECT status FROM gateway_peer_assignments WHERE id = ? LIMIT 1', [assignment.id]))[0][0]?.status || null;
      }
    }
    await conn.commit();
    return {duplicate: false, operationStatus: result, assignmentStatus};
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

/**
 * Polls an assignment until ACTIVE/FAILED/REVOKED or timeout.
 * Returns the last seen row, or {status:'TIMEOUT', ...} marker fields.
 */
export async function waitForAssignmentActive(assignmentId, {timeoutMs, pollMs, poolOverride} = {}) {
  const pool = poolOf(poolOverride);
  const waitMs = timeoutMs ?? env.gateway.provisionTimeoutMs;
  const intervalMs = pollMs ?? env.gateway.provisionPollMs;
  const deadline = Date.now() + waitMs;
  let last = {id: assignmentId, status: 'UNKNOWN'};
  for (;;) {
    const [rows] = await pool.query('SELECT * FROM gateway_peer_assignments WHERE id = ? LIMIT 1', [assignmentId]);
    if (rows[0]) last = rows[0];
    if (['ACTIVE', 'FAILED', 'REVOKED'].includes(last.status)) return last;
    if (Date.now() >= deadline) return {...last, timeout: true};
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
