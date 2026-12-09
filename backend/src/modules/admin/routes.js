import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/errors.js';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/admin.js';
import { parseBody } from '../../utils/validate.js';
import { getPool } from '../../db/pool.js';
import { auditLog } from '../../utils/audit.js';

const router = Router();

const roleSchema = z.object({ role: z.enum(['user', 'support', 'operator', 'admin']) });
const planSchema = z.object({ planTier: z.string().min(2).max(32), billingStatus: z.enum(['none','pending','active','past_due','canceled']).optional() });
const statusSchema = z.object({ status: z.enum(['active','suspended','deleted']) });

router.use(requireAuth, requireRole('support'));

// Admin overview
router.get('/overview', asyncHandler(async (_req, res) => {
  const pool = getPool();
  const [[users]] = await pool.query(`SELECT COUNT(*) AS total, SUM(status='active') AS active FROM vpn_users`);
  const [[devices]] = await pool.query(`SELECT COUNT(*) AS total, SUM(status='active') AS active FROM vpn_devices`);
  const [[subs]] = await pool.query(`SELECT COUNT(*) AS total, SUM(status='active') AS active FROM subscriptions`);
  const [[payments]] = await pool.query(`SELECT COUNT(*) AS total, SUM(status='success') AS success, SUM(status='failed') AS failed FROM payments`);
  res.json({ users, devices, subscriptions: subs, payments });
}));

// List users (support+). No secrets.
router.get('/users', asyncHandler(async (req, res) => {
  const pool = getPool();
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const [rows] = await pool.query(
    `SELECT id, email, role, status, plan_tier, billing_status, plan_expires_at, created_at
     FROM vpn_users ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
  );
  res.json({ items: rows });
}));

router.get('/users/:id', asyncHandler(async (req, res) => {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT id, email, role, status, plan_tier, billing_status, plan_expires_at, created_at, updated_at
     FROM vpn_users WHERE id = ? LIMIT 1`,
    [req.params.id]
  );
  const user = rows[0];
  if (!user) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  const [devices] = await pool.query(
    `SELECT id, device_label, platform, status, last_seen_at, created_at FROM vpn_devices WHERE user_id = ? ORDER BY created_at DESC`,
    [req.params.id]
  );
  const [subs] = await pool.query(
    `SELECT id, plan_code, provider, status, current_period_start, current_period_end, cancel_at_period_end, created_at
     FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`,
    [req.params.id]
  );
  res.json({ user, devices, subscriptions: subs });
}));

// Update role (admin only)
router.patch('/users/:id/role', requireRole('admin'), asyncHandler(async (req, res) => {
  const { role } = parseBody(roleSchema, req);
  const pool = getPool();
  const [result] = await pool.query('UPDATE vpn_users SET role = ? WHERE id = ?', [role, req.params.id]);
  if (result.affectedRows === 0) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  await auditLog({ actorUserId: req.auth.userId, actorRole: req.auth.role, action: 'admin.user_role_changed', targetType: 'user', targetId: req.params.id, details: { role }, ip: req.ip });
  res.json({ ok: true });
}));

// Suspend/activate (operator+)
router.patch('/users/:id/status', requireRole('operator'), asyncHandler(async (req, res) => {
  const { status } = parseBody(statusSchema, req);
  const pool = getPool();
  const [result] = await pool.query('UPDATE vpn_users SET status = ? WHERE id = ?', [status, req.params.id]);
  if (result.affectedRows === 0) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  // Revoke sessions when suspending/deleting
  if (status !== 'active') {
    await pool.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [req.params.id]);
  }
  await auditLog({ actorUserId: req.auth.userId, actorRole: req.auth.role, action: 'admin.user_status_changed', targetType: 'user', targetId: req.params.id, details: { status }, ip: req.ip });
  res.json({ ok: true });
}));

// Manual plan override (admin only) - for support/compensation; billing source of truth remains payments
router.patch('/users/:id/plan', requireRole('admin'), asyncHandler(async (req, res) => {
  const body = parseBody(planSchema, req);
  const pool = getPool();
  const [planRows] = await pool.query('SELECT code FROM vpn_plans WHERE code = ? LIMIT 1', [body.planTier]);
  if (!planRows[0]) return res.status(400).json({ error: { code: 'INVALID_PLAN', message: 'Unknown plan' } });
  const billingStatus = body.billingStatus || 'active';
  await pool.query(`UPDATE vpn_users SET plan_tier=?, billing_status=?, updated_at=NOW() WHERE id=?`, [body.planTier, billingStatus, req.params.id]);
  await auditLog({ actorUserId: req.auth.userId, actorRole: req.auth.role, action: 'admin.user_plan_changed', targetType: 'user', targetId: req.params.id, details: body, ip: req.ip });
  res.json({ ok: true });
}));

// Payments list (support+)
router.get('/payments', asyncHandler(async (req, res) => {
  const pool = getPool();
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  const [rows] = await pool.query(
    `SELECT p.id, p.user_id, u.email, p.provider, p.provider_reference, p.amount_kobo, p.currency, p.status, p.channel, p.paid_at, p.created_at
     FROM payments p JOIN vpn_users u ON u.id = p.user_id
     ORDER BY p.created_at DESC LIMIT ${limit}`
  );
  res.json({ items: rows });
}));

// Subscriptions list
router.get('/subscriptions', asyncHandler(async (req, res) => {
  const pool = getPool();
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
  const [rows] = await pool.query(
    `SELECT s.id, s.user_id, u.email, s.plan_code, s.provider, s.status, s.current_period_start, s.current_period_end, s.cancel_at_period_end, s.created_at
     FROM subscriptions s JOIN vpn_users u ON u.id = s.user_id
     ORDER BY s.created_at DESC LIMIT ${limit}`
  );
  res.json({ items: rows });
}));

// Audit logs (admin/operator)
router.get('/audit-logs', requireRole('operator'), asyncHandler(async (req, res) => {
  const pool = getPool();
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 100));
  const [rows] = await pool.query(
    `SELECT id, actor_user_id, actor_role, action, target_type, target_id, details_json, ip, created_at
     FROM audit_logs ORDER BY created_at DESC LIMIT ${limit}`
  );
  res.json({ items: rows });
}));

// Gateway/servers admin view
router.get('/gateways', asyncHandler(async (_req, res) => {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT s.id, s.name, s.hostname, s.public_ip, s.wg_port, s.status, s.capacity_score, s.updated_at,
            l.country_code, l.country_name, l.city, l.region_label
     FROM vpn_servers s JOIN vpn_server_locations l ON l.id = s.location_id
     ORDER BY l.country_code, s.name`
  );
  res.json({ items: rows });
}));

export default router;
