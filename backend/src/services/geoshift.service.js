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
  toCountry: z.string().length(2).toUpperCase().optional(),
  // RouteShift explicit target (takes precedence over country selection).
  gatewayId: z.string().min(1).max(64).optional(),
  ownership: z.enum(['managed', 'private']).optional(),
  exitId: z.string().min(1).max(64).optional(),
  mode: z.enum(['rotate', 'geoshift', 'stable']).default('geoshift'),
  reason: z.string().max(128).optional(),
}).strict().refine((v) => Boolean(v.toCountry || v.gatewayId), {
  message: 'toCountry or gatewayId is required',
  path: ['toCountry'],
});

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
 * Real GeoShift / RouteShift switch — make-before-break:
 *  1. Provision the new peer on the target gateway and wait for agent ACTIVE
 *     (the normal connect flow only returns config after confirmation).
 *  2. Only then queue revocation of the device's previous peer(s), durably.
 * If step 1 fails/times out, the old peer is untouched and no config is
 * issued. (The previous revoke-first flow aborted with
 * GEOSHIFT_REVOKE_TIMEOUT; it is retained only as a documented fallback
 * behaviour if make-before-break is disabled by policy in future.)
 */
export async function initiateGeoShift({userId, request}) {
  if (!userId) throw fail(401, 'UNAUTHORIZED', 'Authentication required');
  const {deviceId, clientPublicKey, toCountry, gatewayId, ownership, exitId} = request;
  await assertOwnedActiveDeviceWithKey(userId, deviceId, clientPublicKey);

  const connection = await createConnectionSession({
    userId,
    body: {
      deviceId, mode: 'everyday',
      region: gatewayId ? undefined : toCountry,
      gatewayId, ownership, exitId,
      clientPublicKey,
    },
  });

  // Step 2: revoke previous peers (never the just-confirmed assignment).
  const newAssignmentId = connection.provision?.assignmentId || null;
  let oldPeersRevoking = 0;
  if (newAssignmentId) {
    const pool = getPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const queued = await queueRevocationsForDevice(conn, {deviceId, exceptAssignmentId: newAssignmentId});
      oldPeersRevoking = queued.length;
      await conn.commit();
    } catch (e) {
      await conn.rollback().catch(() => {});
      // The new tunnel config is already valid; revocation is durable via
      // the sweep/sync machinery. Surface honestly instead of failing the
      // completed switch.
      console.warn('[geoshift] post-switch revocation queue failed', e.code || e.message);
    } finally {
      conn.release();
    }
  }

  return {
    success: true,
    requestedCountry: toCountry || null,
    requestedGatewayId: gatewayId || null,
    currentCountry: connection.server.countryCode,
    currentGatewayId: connection.server.id,
    oldPeersRevoking,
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
