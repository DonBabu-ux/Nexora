import {z} from 'zod';
import {getPool} from '../config/db.js';
import {env} from '../config/env.js';
import {createConnectionSession} from './connections.service.js';
import {findNonTerminalAssignmentForDevice, queueRevocationsForDevice} from './gatewayProvisioning.service.js';
import {getNetworkPreferences, updateNetworkPreferences} from './network.service.js';

export const geoShiftRequestSchema = z.object({
  deviceId: z.string().min(1),
  clientPublicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'clientPublicKey must be a WireGuard public key'),
  fromCountry: z.string().length(2).toUpperCase().optional(),
  toCountry: z.string().length(2).toUpperCase(),
  mode: z.enum(['rotate', 'geoshift', 'stable']).default('geoshift'),
  reason: z.string().max(128).optional(),
}).strict();

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

async function assertOwnedActiveDeviceWithKey(userId, deviceId, publicKey) {
  const pool = getPool();
  const [dRows] = await pool.query(
    'SELECT status FROM vpn_devices WHERE id = ? AND user_id = ? LIMIT 1',
    [deviceId, userId],
  );
  if (!dRows[0] || dRows[0].status !== 'active') {
    throw fail(403, 'DEVICE_NOT_ACTIVE', 'Device not found or not active');
  }
  const [kRows] = await pool.query(
    `SELECT 1 AS ok FROM device_public_keys WHERE device_id = ? AND public_key = ? AND active = 1 LIMIT 1`,
    [deviceId, publicKey],
  );
  if (!kRows.length) {
    throw fail(403, 'DEVICE_KEY_MISMATCH', 'clientPublicKey does not match the registered device key');
  }
}

/**
 * Real GeoShift: revoke the device's current gateway peer (confirmed by the
 * agent), then provision a fresh peer on a gateway in the target country via
 * the normal connection flow (which only returns config after the new peer
 * is confirmed). If the old peer cannot be confirmed revoked in time, the
 * shift aborts honestly — the old assignment remains REVOKING for the sweep/
 * sync machinery and no new config is issued.
 */
export async function initiateGeoShift({userId, request}) {
  if (!userId) throw fail(401, 'UNAUTHORIZED', 'Authentication required');
  const {deviceId, clientPublicKey, toCountry} = request;
  await assertOwnedActiveDeviceWithKey(userId, deviceId, clientPublicKey);

  const existing = await findNonTerminalAssignmentForDevice(deviceId);
  if (existing) {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await queueRevocationsForDevice(conn, {deviceId});
      await conn.commit();
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      conn.release();
    }
    const deadline = Date.now() + env.gateway.provisionTimeoutMs + 10000;
    for (;;) {
      const current = await findNonTerminalAssignmentForDevice(deviceId);
      if (!current || current.status === 'REVOKED') break;
      if (Date.now() >= deadline) {
        throw fail(503, 'GEOSHIFT_REVOKE_TIMEOUT', 'Previous gateway peer revocation was not confirmed in time; GeoShift aborted and no new configuration was issued');
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  const connection = await createConnectionSession({
    userId,
    body: {deviceId, mode: 'everyday', region: toCountry, clientPublicKey},
  });
  return {
    success: true,
    requestedCountry: toCountry,
    currentCountry: connection.server.countryCode,
    connection,
  };
}

export async function getGeoShiftStatus(userId) {
  const pool = getPool();
  const prefs = await getNetworkPreferences(userId);
  let session = null;
  try {
    const [rows] = await pool.query(
      `SELECT cs.status, sl.country_code
       FROM vpn_connection_sessions cs
       LEFT JOIN vpn_servers s ON s.id = cs.server_id
       LEFT JOIN vpn_server_locations sl ON sl.id = s.location_id
       WHERE cs.user_id = ? ORDER BY cs.started_at DESC LIMIT 1`,
      [userId],
    );
    session = rows[0] || null;
  } catch (e) {
    if (!e || e.code !== 'ER_NO_SUCH_TABLE') throw e;
  }
  return {
    currentCountry: session?.country_code || null,
    sessionStatus: session?.status || null,
    connected: false, // device handshake is only observable on-device
    autoRotate: prefs.autoRotate,
    rotationInterval: prefs.rotationIntervalMinutes,
    preferredCountry: prefs.preferredCountry,
    lastRotation: null,
  };
}

export async function setAutoRotate(userId, enabled, intervalMinutes) {
  const result = await updateNetworkPreferences(userId, {
    autoRotate: !!enabled,
    rotationIntervalMinutes: intervalMinutes === undefined ? undefined : intervalMinutes,
  });
  return {ok: true, enabled: !!enabled, intervalMinutes: intervalMinutes ?? null, preferences: result.preferences};
}
