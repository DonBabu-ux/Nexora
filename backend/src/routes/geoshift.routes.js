import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { initiateGeoShift, getGeoShiftStatus, setAutoRotate, geoShiftRequestSchema } from '../services/geoshift.service.js';
import { requireAuth } from '../middleware/auth.js';
import { getPool } from '../config/db.js';

const router = Router();
const gsLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.post('/rotation', requireAuth, gsLimiter, asyncHandler(async (req, res) => {
  const request = parseBody(geoShiftRequestSchema, req);
  const result = await initiateGeoShift({userId: req.auth.userId, request});
  res.json(result);
}));

router.get('/status', requireAuth, gsLimiter, asyncHandler(async (req, res) => {
  const status = await getGeoShiftStatus(req.auth.userId);
  res.json(status);
}));

router.post('/policy', requireAuth, gsLimiter, asyncHandler(async (req, res) => {
  const { enabled, intervalMinutes } = req.body || {};
  const result = await setAutoRotate(req.auth.userId, enabled, intervalMinutes);
  res.json(result);
}));

router.get('/locations', requireAuth, gsLimiter, asyncHandler(async (req, res) => {
  const pool = getPool();
  const [rows] = await pool.query('SELECT DISTINCT country_code, country_name FROM vpn_server_locations WHERE active = TRUE ORDER BY country_code');
  res.json({ locations: rows.map((r) => ({ code: r.country_code, name: r.country_name })) });
}));

export default router;
