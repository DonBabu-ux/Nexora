import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { registerSchema, loginSchema, refreshSchema, registerUser, loginUser, refreshSession, logoutSession } from '../services/auth.service.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const authLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const refreshLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.post('/register', authLimiter, asyncHandler(async (req, res) => {
  const body = parseBody(registerSchema, req);
  const user = await registerUser(body);
  res.status(201).json({ user });
}));

router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  const body = parseBody(loginSchema, req);
  const result = await loginUser(body);
  res.json(result);
}));

router.post('/refresh', refreshLimiter, asyncHandler(async (req, res) => {
  const body = parseBody(refreshSchema, req);
  const result = await refreshSession(body);
  res.json(result);
}));

router.post('/logout', asyncHandler(async (req, res) => {
  // Allow logout by refresh token (body) or by authenticated session.
  const token = req.body && typeof req.body.refreshToken === 'string' ? req.body.refreshToken : null;
  let sessionId = null;
  if (!token && req.headers.authorization) {
    // best-effort: requireAuth will 401 if invalid; we want logout to be easy, so handle manually
    try { await requireAuth(req, res, () => {}); sessionId = req.auth?.sessionId || null; } catch { /* ignore */ }
  }
  await logoutSession({ sessionId, refreshToken: token });
  res.json({ ok: true });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  // Minimal self endpoint for validation; does not expose secrets.
  const { getPool } = await import('../config/db.js');
  const pool = getPool();
  let rows;
  try {
    [rows] = await pool.query('SELECT id, email, display_name, plan_tier, status, created_at FROM vpn_users WHERE id = ? LIMIT 1', [req.auth.userId]);
  } catch (e) {
    if (!e || e.code !== 'ER_BAD_FIELD_ERROR') throw e;
    [rows] = await pool.query('SELECT id, email, plan_tier, status, created_at FROM vpn_users WHERE id = ? LIMIT 1', [req.auth.userId]);
  }
  const user = rows[0];
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  res.json({ user: { id: user.id, email: user.email, displayName: user.display_name || null, planTier: user.plan_tier, status: user.status, createdAt: user.created_at }, session: req.auth });
}));

export default router;
