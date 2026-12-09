import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { randomToken, sha256Hex } from './crypto.js';

export function signAccessToken({ userId, deviceId, sessionId }) {
  return jwt.sign(
    { sub: userId, did: deviceId || null, sid: sessionId, typ: 'access' },
    env.jwt.accessSecret,
    { expiresIn: env.jwt.accessTtlSeconds, algorithm: 'HS256' }
  );
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.jwt.accessSecret, { algorithms: ['HS256'] });
  if (payload.typ !== 'access') throw Object.assign(new Error('Invalid token type'), { status: 401, code: 'INVALID_TOKEN' });
  return payload;
}

export function newRefreshToken() {
  const token = randomToken(48);
  return { token, hash: sha256Hex(token) };
}

export function refreshExpiryDate() {
  const d = new Date();
  d.setDate(d.getDate() + env.jwt.refreshTtlDays);
  return d;
}
