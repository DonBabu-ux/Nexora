import { z } from 'zod';
import { getPool } from '../config/db.js';
import { newId } from '../utils/ids.js';
import { getRecommendedServer } from './servers.service.js';

export const connectSchema = z.object({
  deviceId: z.string().min(1),
  mode: z.enum(['everyday', 'fortress', 'maxPrivacy', 'economy']).default('everyday'),
  region: z.string().length(2).optional(),
  // Client-generated WireGuard public key (private key stays on device)
  clientPublicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'clientPublicKey must be a WireGuard public key'),
});

function buildClientConfig({ privateKeyPlaceholder, address, dns, serverPublicKey, endpoint, allowedIps = '0.0.0.0/0, ::/0', keepalive = 25 }) {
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

export async function createConnectionSession({ userId, body }) {
  const pool = getPool();

  // Verify device belongs to active user
  const [dRows] = await pool.query(
    'SELECT id, status FROM vpn_devices WHERE id = ? AND user_id = ? LIMIT 1',
    [body.deviceId, userId]
  );
  const device = dRows[0];
  if (!device || device.status !== 'active') {
    const err = new Error('Device not found or not active'); err.status = 403; err.code = 'DEVICE_NOT_ACTIVE'; throw err;
  }

  // The tunnel can only be issued for the exact public key registered to this
  // device at registration time (PoP-verified). A different client key must
  // register as a device first; otherwise anyone who learns a deviceId could
  // obtain tunnel config for an arbitrary keypair.
  const [kRows] = await pool.query(
    `SELECT 1 AS ok FROM device_public_keys
     WHERE device_id = ? AND public_key = ? AND active = 1 LIMIT 1`,
    [body.deviceId, body.clientPublicKey]
  );
  if (!kRows.length) {
    const err = new Error('clientPublicKey does not match the registered device key');
    err.status = 403; err.code = 'DEVICE_KEY_MISMATCH'; throw err;
  }
  await pool.query('UPDATE vpn_devices SET last_seen_at = NOW() WHERE id = ?', [body.deviceId]);

  // Pick gateway
  const server = await getRecommendedServer(body.mode, body.region);
  if (!server) {
    const err = new Error('No active gateway available. Configure a gateway server first.'); err.status = 503; err.code = 'NO_GATEWAY_AVAILABLE'; throw err;
  }
  if (!server.wgPublicKey) {
    const err = new Error('Gateway is missing WireGuard public key configuration'); err.status = 503; err.code = 'GATEWAY_NOT_CONFIGURED'; throw err;
  }

  // Assign a tunnel address (simple deterministic pool for MVP; production uses gateway-agent IPAM)
  const sessionId = newId();
  const peerId = newId();
  const octet = (Math.floor(Math.random() * 200) + 2); // 10.66.0.2-201
  const address = `10.66.0.${octet}/32`;
  const dns = '10.66.0.1';
  const endpoint = `${server.publicIp}:${server.wgPort || 51820}`;

  // Store session metadata (no traffic content)
  await pool.query(
    `INSERT INTO vpn_connection_sessions (id, user_id, device_id, server_id, mode, status, client_public_key, tunnel_address, started_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, NOW())`,
    [sessionId, userId, body.deviceId, server.id, body.mode, body.clientPublicKey, address]
  ).catch(async (e) => {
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
      await pool.query(
        `INSERT INTO vpn_connection_sessions (id, user_id, device_id, server_id, mode, status, client_public_key, tunnel_address, started_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, NOW())`,
        [sessionId, userId, body.deviceId, server.id, body.mode, body.clientPublicKey, address]
      );
    } else {
      throw e;
    }
  });

  // The config includes a placeholder private key; the mobile app replaces it with its locally stored private key.
  const config = buildClientConfig({
    privateKeyPlaceholder: '<CLIENT_PRIVATE_KEY_ON_DEVICE>',
    address,
    dns,
    serverPublicKey: server.wgPublicKey,
    endpoint,
  });

  return {
    session: { id: sessionId, status: 'pending', mode: body.mode },
    server: { id: server.id, name: server.name, countryCode: server.countryCode, city: server.city, endpoint },
    tunnel: { address, dns, mtu: 1280, keepaliveSeconds: 25 },
    // Client-side WireGuard config template (private key must be inserted on device only)
    wireguardConfigTemplate: config,
    note: 'Insert your device-generated WireGuard private key locally. Never send private keys to the server.',
  };
}

export async function endConnectionSession({ userId, sessionId }) {
  const pool = getPool();
  await pool.query(
    `UPDATE vpn_connection_sessions SET status='ended', ended_at=NOW() WHERE id=? AND user_id=? AND status!='ended'`,
    [sessionId, userId]
  );
  return { ok: true, sessionId };
}
