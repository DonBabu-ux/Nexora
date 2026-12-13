import { z } from 'zod';
import { getPool } from '../config/db.js';
import { newId } from '../utils/ids.js';
import { hashPassword, verifyPassword, sha256Hex, timingSafeEqualStr } from '../utils/crypto.js';
import { signAccessToken, newRefreshToken, refreshExpiryDate } from '../utils/tokens.js';

export const registerSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(10).max(128),
  // Optional full name from registration (persisted when migration 0013 is
  // applied; accepted-and-ignored on older schemas via fallback below).
  name: z.string().trim().min(1).max(128).optional(),
  displayName: z.string().trim().min(1).max(128).optional(),
});

export const loginSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(128),
  deviceId: z.string().max(64).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(512),
});

function issueTokens({ userId, deviceId, sessionId }) {
  const accessToken = signAccessToken({ userId, deviceId, sessionId });
  const refresh = newRefreshToken();
  return { accessToken, refreshToken: refresh.token, refreshTokenHash: refresh.hash, refreshExpiresAt: refreshExpiryDate() };
}

export async function registerUser({ email, password, name, displayName }) {
  const cleanDisplayName = (displayName || name || '').trim() || null;
  const pool = getPool();
  const id = newId();
  const passwordHash = await hashPassword(password);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existing] = await conn.query('SELECT id FROM vpn_users WHERE email = ? LIMIT 1', [email]);
    if (existing.length) {
      const err = new Error('Email already registered');
      err.status = 409; err.code = 'EMAIL_EXISTS';
      throw err;
    }
    try {
      await conn.query(
        'INSERT INTO vpn_users (id, email, display_name, password_hash, status, plan_tier) VALUES (?, ?, ?, ?, \'active\', \'ESSENTIAL\')',
        [id, email, cleanDisplayName, passwordHash]
      );
    } catch (e) {
      if (!e || e.code !== 'ER_BAD_FIELD_ERROR') throw e;
      // Pre-0013 schema: fall back to the original insert shape.
      await conn.query(
        'INSERT INTO vpn_users (id, email, password_hash, status, plan_tier) VALUES (?, ?, ?, \'active\', \'ESSENTIAL\')',
        [id, email, passwordHash]
      );
    }
    await conn.commit();
    return { id, email, displayName: cleanDisplayName, planTier: 'ESSENTIAL' };
  } catch (e) {
    await conn.rollback();
    // Race-safe duplicate
    if ((e && ((e.code === 'ER_DUP_ENTRY' || e.code === '23505') || e.code === '23505'))) {
      const err = new Error('Email already registered'); err.status = 409; err.code = 'EMAIL_EXISTS'; throw err;
    }
    throw e;
  } finally {
    conn.release();
  }
}

export async function loginUser({ email, password, deviceId }) {
  const pool = getPool();
  let rows;
  try {
    [rows] = await pool.query('SELECT id, email, display_name, password_hash, status, plan_tier FROM vpn_users WHERE email = ? LIMIT 1', [email]);
  } catch (e) {
    if (!e || e.code !== 'ER_BAD_FIELD_ERROR') throw e;
    [rows] = await pool.query('SELECT id, email, password_hash, status, plan_tier FROM vpn_users WHERE email = ? LIMIT 1', [email]);
  }
  const user = rows[0];
  // Use constant-work-ish response for unknown user (still do a hash verify against dummy to reduce timing oracle)
  const dummyHash = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQxMjM0NTY3OA$9mX0kP1vQyq3J3n1aYq2p3v4r5s6t7u8v9w0x1y2z3A';
  const ok = user ? await verifyPassword(user.password_hash, password) : await verifyPassword(dummyHash, password);
  if (!user || !ok || user.status !== 'active') {
    const err = new Error('Invalid credentials'); err.status = 401; err.code = 'INVALID_CREDENTIALS'; throw err;
  }
  if (deviceId) {
    const [drows] = await pool.query('SELECT id, status, user_id FROM vpn_devices WHERE id = ? LIMIT 1', [deviceId]);
    const dev = drows[0];
    if (!dev || dev.user_id !== user.id || dev.status !== 'active') {
      const err = new Error('Device not registered or not active'); err.status = 403; err.code = 'DEVICE_NOT_AUTHORIZED'; throw err;
    }
  }
  const sessionId = newId();
  const tokens = issueTokens({ userId: user.id, deviceId: deviceId || null, sessionId });
  await pool.query(
    'INSERT INTO user_sessions (id, user_id, device_id, refresh_token_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
    [sessionId, user.id, deviceId || null, tokens.refreshTokenHash, tokens.refreshExpiresAt]
  );
  return {
    user: { id: user.id, email: user.email, displayName: user.display_name || null, planTier: user.plan_tier },
    session: { id: sessionId, deviceId: deviceId || null },
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900),
  };
}

export async function refreshSession({ refreshToken }) {
  const pool = getPool();
  const hash = sha256Hex(refreshToken);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT s.id, s.user_id, s.device_id, s.refresh_token_hash, s.expires_at, s.revoked_at, d.status AS device_status
       FROM user_sessions s LEFT JOIN vpn_devices d ON d.id = s.device_id
       WHERE s.refresh_token_hash = ? LIMIT 1 FOR UPDATE`,
      [hash]
    );
    const s = rows[0];
    if (!s || s.revoked_at || new Date(s.expires_at) <= new Date() || !timingSafeEqualStr(s.refresh_token_hash, hash)) {
      const err = new Error('Invalid refresh token'); err.status = 401; err.code = 'INVALID_REFRESH_TOKEN'; throw err;
    }
    if (s.device_status && s.device_status !== 'active') {
      // Revoke session if device was revoked.
      await conn.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = ?', [s.id]);
      await conn.commit();
      const err = new Error('Device revoked'); err.status = 401; err.code = 'DEVICE_REVOKED'; throw err;
    }
    // Rotate: revoke old session, create new.
    await conn.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL', [s.id]);
    const sessionId = newId();
    const tokens = issueTokens({ userId: s.user_id, deviceId: s.device_id, sessionId });
    await conn.query(
      'INSERT INTO user_sessions (id, user_id, device_id, refresh_token_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
      [sessionId, s.user_id, s.device_id, tokens.refreshTokenHash, tokens.refreshExpiresAt]
    );
    await conn.commit();
    return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, session: { id: sessionId, deviceId: s.device_id }, expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900) };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function logoutSession({ sessionId, refreshToken }) {
  const pool = getPool();
  if (refreshToken) {
    const hash = sha256Hex(refreshToken);
    await pool.query('UPDATE user_sessions SET revoked_at = NOW() WHERE refresh_token_hash = ? AND revoked_at IS NULL', [hash]);
  } else if (sessionId) {
    await pool.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL', [sessionId]);
  }
  return { ok: true };
}
