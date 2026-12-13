import {z} from 'zod';
import {getPool} from '../config/db.js';
import {env} from '../config/env.js';
import {newId} from '../utils/ids.js';
import {intToIpv4, parseCidr} from '../validators/gateway.validator.js';
import {getRecommendedServer} from './servers.service.js';
import {
  createProvisionRequest,
  findNonTerminalAssignmentForDevice,
  getServerById,
  hasActiveGatewayCredential,
  isGatewayAgentEligible,
  waitForAssignmentActive,
} from './gatewayProvisioning.service.js';
import {createMultiHopRoute} from './gatewayLinks.service.js';
import {assertExitSelectable} from './gatewayExits.service.js';

export const connectSchema = z.object({
  deviceId: z.string().min(1),
  mode: z.enum(['everyday', 'fortress', 'maxPrivacy', 'economy']).default('everyday'),
  region: z.string().length(2).optional(),
  // RouteShift explicit selection (all optional; validated server-side).
  gatewayId: z.string().min(1).max(64).optional(),
  ownership: z.enum(['managed', 'private']).optional(),
  exitId: z.string().min(1).max(64).optional(),
  multiHop: z.object({
    entryGatewayId: z.string().min(1).max(64),
    exitGatewayId: z.string().min(1).max(64),
  }).strict().optional(),
  // Client-generated WireGuard public key (private key stays on device)
  clientPublicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'clientPublicKey must be a WireGuard public key'),
});

function buildClientConfig({privateKeyPlaceholder, address, dns, serverPublicKey, endpoint, allowedIps = '0.0.0.0/0, ::/0', keepalive = 25}) {
  // Client inserts its own private key locally. Server never sees private key.
  return [
    '[Interface]',
    `PrivateKey = ${privateKeyPlaceholder}`,
    `Address = ${address}`,
    `DNS = ${dns}`,
    '',
    '[Peer]',
    `PublicKey = ${serverPublicKey}`,
    `AllowedIPs = ${allowedIps}`,
    `Endpoint = ${endpoint}`,
    `PersistentKeepalive = ${keepalive}`,
    '',
  ].join('\n');
}

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

function dnsForPool(addressPoolCidr) {
  const parsed = parseCidr(addressPoolCidr || '10.66.0.0/24');
  if (!parsed) return '10.66.0.1';
  return intToIpv4((parsed.network + 1) >>> 0);
}

async function insertConnectionSession(pool, {userId, body, serverId, status, address}) {
  const sessionId = newId();
  const doInsert = () => pool.query(
    `INSERT INTO vpn_connection_sessions (id, user_id, device_id, server_id, mode, status, client_public_key, tunnel_address, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [sessionId, userId, body.deviceId, serverId, body.mode, status, body.clientPublicKey, address],
  );
  try {
    await doInsert();
  } catch (e) {
    // Table may not exist on old DBs; create minimal table on demand (MySQL-safe fallback)
    if (e && (e.code === 'ER_NO_SUCH_TABLE' || e.code === '42P01')) {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS vpn_connection_sessions (
          id CHAR(26) NOT NULL PRIMARY KEY,
          user_id CHAR(26) NOT NULL,
          device_id CHAR(26) NULL,
          server_id CHAR(26) NULL,
          mode VARCHAR(32) NOT NULL DEFAULT 'everyday',
          status VARCHAR(32) NOT NULL DEFAULT 'pending',
          client_public_key VARCHAR(128),
          tunnel_address VARCHAR(64),
          started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          ended_at TIMESTAMP NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await doInsert();
    } else {
      throw e;
    }
  }
  return sessionId;
}

function sessionResponse({sessionId, sessionStatus, body, server, address, tunnelAddress, provision}) {
  const dns = dnsForPool(server.addressPoolCidr);
  const endpoint = `${server.publicIp}:${server.wgPort || 51820}`;
  const config = buildClientConfig({
    privateKeyPlaceholder: '<CLIENT_PRIVATE_KEY_ON_DEVICE>',
    address: tunnelAddress,
    dns,
    serverPublicKey: server.wgPublicKey,
    endpoint,
  });
  return {
    session: {id: sessionId, status: sessionStatus, mode: body.mode},
    server: {
      id: server.id, name: server.name, countryCode: server.countryCode, city: server.city, endpoint,
      ownership: server.ownershipType || server.ownership || 'managed',
      label: server.label || null,
      routingScore: server.routingScore ?? null,
      scoreBreakdown: server.scoreBreakdown ?? null,
    },
    tunnel: {address: tunnelAddress, dns, mtu: 1280, keepaliveSeconds: 25},
    provision,
    // Client-side WireGuard config template (private key must be inserted on device only)
    wireguardConfigTemplate: config,
    note: 'Insert your device-generated WireGuard private key locally. Never send private keys to the server.',
  };
}

/**
 * Agent-mode resolution. Returns an outcome instead of throwing for the
 * expected timeout/failed paths so the caller can persist the session row
 * with the correct status before surfacing the descriptive error.
 * outcome: {kind:'active', server, tunnelAddress, assignmentId}
 *        | {kind:'timeout'|'failed', server, tunnelAddress, assignmentId, lastError}
 */
async function resolveViaAgent({userId, body}) {
  // RouteShift multi-hop: provision the client peer on the ENTRY gateway
  // only once the entry<->exit link is ACTIVE (fail-closed inside).
  if (body.multiHop) {
    const route = await createMultiHopRoute({
      userId,
      deviceId: body.deviceId,
      publicKey: body.clientPublicKey,
      entryGatewayId: body.multiHop.entryGatewayId,
      exitGatewayId: body.multiHop.exitGatewayId,
      exitId: body.exitId || null,
    });
    const waited = route.assignment.status === 'ACTIVE'
      ? route.assignment
      : await waitForAssignmentActive(route.assignmentId);
    const tunnelAddress = waited.tunnel_address || waited.tunnelAddress || route.assignment.tunnel_address || route.assignment.tunnelAddress;
    if (waited.status === 'ACTIVE') {
      return {
        kind: 'active', server: route.entryServer, tunnelAddress, assignmentId: route.assignmentId,
        multiHop: {linkId: route.linkId, exitGatewayId: route.exitServerId, routeAssignmentId: route.routeAssignmentId},
        exitId: body.exitId || null,
      };
    }
    if (waited.timeout) return {kind: 'timeout', server: route.entryServer, tunnelAddress, assignmentId: route.assignmentId};
    return {kind: 'failed', server: route.entryServer, tunnelAddress, assignmentId: route.assignmentId, lastError: waited.last_error || null};
  }

  const existing = await findNonTerminalAssignmentForDevice(body.deviceId);
  let switching = false;
  if (existing) {
    if (existing.public_key !== body.clientPublicKey) {
      throw fail(409, 'PEER_ROTATION_IN_PROGRESS', 'This device has a peer provisioned for a different key; revoke the old device identity first');
    }
    const server = await getServerById(existing.server_id);
    if (!server || !server.wgPublicKey) {
      throw fail(503, 'GATEWAY_NOT_CONFIGURED', 'Gateway for the existing peer assignment is missing WireGuard configuration');
    }
    const tunnelAddress = existing.tunnel_address;
    const targetMismatch = Boolean(
      (body.gatewayId && body.gatewayId !== existing.server_id) ||
      (body.region && server.countryCode && server.countryCode !== body.region) ||
      (body.exitId && existing.exit_id && existing.exit_id !== body.exitId),
    );
    if (targetMismatch) {
      // Make-before-break: provision on the new target first (parallel
      // assignment); the caller (GeoShift/switch) revokes the old peer only
      // after this connect returns ACTIVE.
      switching = true;
    } else {
      if (existing.status === 'ACTIVE') {
        return {kind: 'active', server, tunnelAddress, assignmentId: existing.id, exitId: existing.exit_id || null};
      }
      if (existing.status === 'REVOKING') {
        throw fail(409, 'PEER_ROTATION_IN_PROGRESS', 'Peer revocation is in progress for this device; retry shortly');
      }
      const waited = await waitForAssignmentActive(existing.id);
      if (waited.status === 'ACTIVE') {
        return {kind: 'active', server, tunnelAddress, assignmentId: existing.id, exitId: existing.exit_id || null};
      }
      if (waited.timeout) {
        return {kind: 'timeout', server, tunnelAddress, assignmentId: existing.id};
      }
      // FAILED/REVOKED: slot released; fall through to a fresh allocation.
    }
  }

  const server = await getRecommendedServer(body.mode, body.region, {
    agentEligible: true,
    heartbeatMaxAgeSeconds: env.gateway.heartbeatMaxAgeSeconds,
    userId,
    ownership: body.ownership || 'auto',
    gatewayId: body.gatewayId || undefined,
  });
  if (!server) {
    throw fail(503, 'GATEWAY_AGENT_UNAVAILABLE', 'No gateway with a confirmed-online agent is available. Configure/online a gateway agent first.');
  }
  if (!server.wgPublicKey) {
    throw fail(503, 'GATEWAY_NOT_CONFIGURED', 'Gateway is missing WireGuard public key configuration');
  }
  if (!(await hasActiveGatewayCredential(server.id)) || !isGatewayAgentEligible(server)) {
    throw fail(503, 'GATEWAY_AGENT_UNAVAILABLE', 'No online gateway agent is available for this gateway. Provisioning cannot be confirmed, so no tunnel configuration will be issued.');
  }

  if (body.exitId) await assertExitSelectable(null, server.id, body.exitId);
  const created = await createProvisionRequest({
    userId, deviceId: body.deviceId, publicKey: body.clientPublicKey, server,
    exitId: body.exitId || null,
    allowParallelAssignment: switching,
  });
  const assignmentId = created.assignment.id;
  const tunnelAddress = created.assignment.tunnelAddress || created.assignment.tunnel_address;
  if (created.assignment.status === 'ACTIVE') {
    return {kind: 'active', server, tunnelAddress, assignmentId, switching, exitId: body.exitId || null};
  }
  const waited = await waitForAssignmentActive(assignmentId);
  if (waited.status === 'ACTIVE') {
    return {kind: 'active', server, tunnelAddress, assignmentId, switching, exitId: body.exitId || null};
  }
  if (waited.timeout) {
    return {kind: 'timeout', server, tunnelAddress, assignmentId};
  }
  return {kind: 'failed', server, tunnelAddress, assignmentId, lastError: waited.last_error || null};
}

export async function createConnectionSession({userId, body}) {
  const pool = getPool();

  // Verify device belongs to active user
  const [dRows] = await pool.query(
    'SELECT id, status FROM vpn_devices WHERE id = ? AND user_id = ? LIMIT 1',
    [body.deviceId, userId],
  );
  const device = dRows[0];
  if (!device || device.status !== 'active') {
    throw fail(403, 'DEVICE_NOT_ACTIVE', 'Device not found or not active');
  }

  // The tunnel can only be issued for the exact public key registered to this
  // device at registration time (PoP-verified). A different client key must
  // register as a device first; otherwise anyone who learns a deviceId could
  // obtain tunnel config for an arbitrary keypair.
  const [kRows] = await pool.query(
    `SELECT 1 AS ok FROM device_public_keys
     WHERE device_id = ? AND public_key = ? AND active = 1 LIMIT 1`,
    [body.deviceId, body.clientPublicKey],
  );
  if (!kRows.length) {
    throw fail(403, 'DEVICE_KEY_MISMATCH', 'clientPublicKey does not match the registered device key');
  }
  await pool.query('UPDATE vpn_devices SET last_seen_at = NOW() WHERE id = ?', [body.deviceId]);

  if (env.gateway.provisioningMode === 'agent') {
    const outcome = await resolveViaAgent({userId, body});
    const {server, tunnelAddress, assignmentId} = outcome;
    if (outcome.kind === 'timeout') {
      const sessionId = await insertConnectionSession(pool, {
        userId, body, serverId: server.id, status: 'pending', address: tunnelAddress,
      });
      const err = fail(503, 'PROVISIONING_TIMEOUT', 'Gateway did not confirm peer provisioning in time. No tunnel configuration was issued; retry to check provisioning status.');
      err.sessionId = sessionId;
      err.assignmentId = assignmentId;
      throw err;
    }
    if (outcome.kind === 'failed') {
      await insertConnectionSession(pool, {
        userId, body, serverId: server.id, status: 'failed', address: tunnelAddress,
      }).catch(() => {});
      const detail = outcome.lastError ? `: ${String(outcome.lastError).slice(0, 200)}` : '';
      throw fail(502, 'GATEWAY_PROVISIONING_FAILED', `Gateway agent rejected peer provisioning${detail}`);
    }
    const sessionId = await insertConnectionSession(pool, {
      userId, body, serverId: server.id, status: 'active', address: tunnelAddress,
    });
    return sessionResponse({
      sessionId,
      sessionStatus: 'active',
      body,
      server,
      tunnelAddress,
      provision: {
        mode: 'agent', assignmentId, status: 'ACTIVE',
        ...(outcome.exitId ? {exitId: outcome.exitId} : {}),
        ...(outcome.switching ? {switching: true} : {}),
        ...(outcome.multiHop ? {multiHop: outcome.multiHop} : {}),
      },
    });
  }

  // Legacy 'template' mode (GATEWAY_PROVISIONING_MODE=template): config
  // template from a configured server row with NO peer provisioning. The
  // session stays 'pending' because nothing was provisioned or confirmed.
  // Migration/dev aid only — agent mode is the default.
  const server = await getRecommendedServer(body.mode, body.region, {
    userId,
    ownership: body.ownership || 'auto',
    gatewayId: body.gatewayId || undefined,
    intelligent: false,
  });
  if (!server) {
    throw fail(503, 'NO_GATEWAY_AVAILABLE', 'No active gateway available. Configure a gateway server first.');
  }
  if (!server.wgPublicKey) {
    throw fail(503, 'GATEWAY_NOT_CONFIGURED', 'Gateway is missing WireGuard public key configuration');
  }
  const octet = (Math.floor(Math.random() * 200) + 2); // 10.66.0.2-201 (legacy)
  const tunnelAddress = `10.66.0.${octet}/32`;
  const sessionId = await insertConnectionSession(pool, {
    userId, body, serverId: server.id, status: 'pending', address: tunnelAddress,
  });
  return sessionResponse({
    sessionId,
    sessionStatus: 'pending',
    body,
    server,
    tunnelAddress,
    provision: {mode: 'template', assignmentId: null, status: 'NOT_PROVISIONED'},
  });
}

/** Recent connection sessions for the account (metadata only, own rows). */
export async function listConnectionHistory(userId, limit = 20) {
  const pool = getPool();
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  try {
    const [rows] = await pool.query(
      `SELECT cs.id, cs.status, cs.mode, cs.tunnel_address, cs.started_at, cs.ended_at,
              sl.country_code, sl.country_name, sl.city
       FROM vpn_connection_sessions cs
       LEFT JOIN vpn_servers s ON s.id = cs.server_id
       LEFT JOIN vpn_server_locations sl ON sl.id = s.location_id
       WHERE cs.user_id = ?
       ORDER BY cs.started_at DESC LIMIT ${safeLimit}`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      mode: r.mode,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      countryCode: r.country_code || null,
      countryName: r.country_name || null,
      city: r.city || null,
    }));
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') return [];
    throw e;
  }
}

export async function endConnectionSession({userId, sessionId}) {
  const pool = getPool();
  await pool.query(
    `UPDATE vpn_connection_sessions SET status='ended', ended_at=NOW() WHERE id=? AND user_id=? AND status!='ended'`,
    [sessionId, userId],
  );
  // Note: the gateway peer assignment intentionally remains provisioned for
  // fast reconnect. It is removed when the device is revoked (M3), replaced,
  // or reconciled away — never by a plain disconnect.
  return {ok: true, sessionId};
}
