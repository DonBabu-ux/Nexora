import { verifyAccessToken } from '../utils/tokens.js';
import { getPool } from '../config/db.js';

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [type, token] = header.split(' ');
    if (type !== 'Bearer' || !token) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Missing bearer token' } });
    }
    const payload = verifyAccessToken(token);
    // Ensure session is still active and device not revoked (critical for revocation to take effect).
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT s.id AS session_id, s.revoked_at, s.expires_at, d.status AS device_status
       FROM user_sessions s
       LEFT JOIN vpn_devices d ON d.id = s.device_id
       WHERE s.id = ? AND s.user_id = ? LIMIT 1`,
      [payload.sid, payload.sub]
    );
    const session = rows[0];
    if (!session || session.revoked_at || new Date(session.expires_at) <= new Date()) {
      return res.status(401).json({ error: { code: 'SESSION_INVALID', message: 'Session is invalid or expired' } });
    }
    if (session.device_status && session.device_status !== 'active') {
      return res.status(401).json({ error: { code: 'DEVICE_REVOKED', message: 'Device has been revoked' } });
    }
    req.auth = { userId: payload.sub, deviceId: payload.did, sessionId: payload.sid };
    next();
  } catch (err) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' } });
  }
}
