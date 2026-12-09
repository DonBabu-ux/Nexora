import { Router } from 'express';
import os from 'os';
import { asyncHandler } from '../../middleware/errors.js';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/admin.js';
import { dbHealth } from '../../db/pool.js';
import { getPool } from '../../db/pool.js';

const router = Router();

// Authenticated system status (support/operator/admin) - no secrets
router.get('/status', requireAuth, requireRole('support'), asyncHandler(async (_req, res) => {
  const db = await dbHealth();
  const pool = getPool();
  let counts = {};
  try {
    const [[u]] = await pool.query('SELECT COUNT(*) AS users FROM vpn_users');
    const [[d]] = await pool.query("SELECT COUNT(*) AS devices FROM vpn_devices WHERE status='active'");
    const [[p]] = await pool.query("SELECT COUNT(*) AS payments_success FROM payments WHERE status='success'");
    counts = { users: u.users, activeDevices: d.devices, paymentsSuccess: p.payments_success };
  } catch (e) {
    counts = { error: 'db query failed' };
  }
  res.json({
    service: 'nexora-control-plane',
    time: new Date().toISOString(),
    node: { version: process.version, uptimeSec: Math.round(process.uptime()) },
    host: { hostname: os.hostname(), platform: process.platform },
    checks: { db },
    counts,
  });
}));

// Gateway health summary (public-safe aggregate; no internal secrets)
router.get('/gateways/health', asyncHandler(async (_req, res) => {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT s.id, s.name, s.status, s.capacity_score, l.country_code, l.city,
            (SELECT h.status FROM vpn_server_health h WHERE h.server_id = s.id ORDER BY h.recorded_at DESC LIMIT 1) AS last_health,
            (SELECT h.recorded_at FROM vpn_server_health h WHERE h.server_id = s.id ORDER BY h.recorded_at DESC LIMIT 1) AS last_seen
     FROM vpn_servers s
     JOIN vpn_server_locations l ON l.id = s.location_id
     ORDER BY l.country_code, s.name`
  );
  res.json({ items: rows, time: new Date().toISOString() });
}));

// Alerts (operator+) - simple threshold-based alerts derived from DB
router.get('/alerts', requireAuth, requireRole('operator'), asyncHandler(async (_req, res) => {
  const pool = getPool();
  const alerts = [];
  // Gateways down/degraded
  const [gw] = await pool.query(
    `SELECT s.id, s.name, s.status, s.capacity_score, l.country_code, l.city
     FROM vpn_servers s JOIN vpn_server_locations l ON l.id = s.location_id
     WHERE s.status IN ('offline','maintenance') OR s.capacity_score < 20`
  );
  for (const g of gw) {
    alerts.push({ severity: g.status === 'offline' ? 'critical' : 'warning', type: 'gateway', message: `Gateway ${g.name} (${g.country_code}-${g.city}) status=${g.status} capacity=${g.capacity_score}` , targetId: g.id });
  }
  // Failed payments in last 24h
  const [[pay]] = await pool.query(`SELECT COUNT(*) AS failed FROM payments WHERE status='failed' AND created_at >= NOW() - INTERVAL 24 HOUR`);
  if (Number(pay.failed) > 0) alerts.push({ severity: 'warning', type: 'payments', message: `${pay.failed} failed payments in last 24h` });
  // Webhook signature failures
  const [[wh]] = await pool.query(`SELECT COUNT(*) AS bad FROM payment_webhook_events WHERE signature_valid=0 AND received_at >= NOW() - INTERVAL 24 HOUR`);
  if (Number(wh.bad) > 0) alerts.push({ severity: 'critical', type: 'security', message: `${wh.bad} invalid webhook signatures in last 24h` });

  res.json({ items: alerts, count: alerts.length, time: new Date().toISOString() });
}));

export default router;
