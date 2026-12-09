import { Router } from 'express';
import { asyncHandler } from '../../middleware/errors.js';
import { requireAuth } from '../../middleware/auth.js';
import { getPool } from '../../db/pool.js';
import { getMySubscription } from '../payments/service.js';
import { auditLog } from '../../utils/audit.js';

const router = Router();

// Public: list active plans
router.get('/plans', asyncHandler(async (_req, res) => {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT code, name, price_cents, currency, device_limit, active
     FROM vpn_plans WHERE active = 1 ORDER BY price_cents ASC`
  );
  res.json({
    plans: rows.map((p) => ({
      code: p.code,
      name: p.name,
      priceMinor: p.price_cents,
      currency: p.currency,
      deviceLimit: p.device_limit,
      active: !!p.active,
    })),
  });
}));

// Authenticated: my subscription/entitlement
router.get('/subscriptions/me', requireAuth, asyncHandler(async (req, res) => {
  const data = await getMySubscription(req.auth.userId);
  if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  res.json(data);
}));

// Authenticated: cancel at period end (local flag; provider-side cancellation can be added when provider subscription codes are used)
router.post('/subscriptions/cancel', requireAuth, asyncHandler(async (req, res) => {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT id FROM subscriptions WHERE user_id = ? AND status IN ('active','pending','past_due') ORDER BY created_at DESC LIMIT 1`,
    [req.auth.userId]
  );
  const sub = rows[0];
  if (!sub) return res.status(404).json({ error: { code: 'NO_SUBSCRIPTION', message: 'No active subscription to cancel' } });
  await pool.query(`UPDATE subscriptions SET cancel_at_period_end = 1, updated_at=NOW() WHERE id = ?`, [sub.id]);
  await pool.query(`UPDATE vpn_users SET billing_status = 'canceled' WHERE id = ?`, [req.auth.userId]);
  await auditLog({ actorUserId: req.auth.userId, actorRole: req.auth.role || 'user', action: 'billing.cancel_requested', targetType: 'subscription', targetId: sub.id, ip: req.ip });
  res.json({ ok: true, subscriptionId: sub.id, cancelAtPeriodEnd: true });
}));

export default router;
