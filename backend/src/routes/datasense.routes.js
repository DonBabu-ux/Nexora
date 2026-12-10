import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { recordUsage, getDailyUsage, getMonthlyUsage, setDataBudget, getConsumptionForecast } from '../services/datasense.service.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const dataLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.post('/usage', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const usage = parseBody(z.object({ user_id: z.string().uuid(), device_id: z.string().uuid().optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), bytes_up: z.number().int().default(0), bytes_down: z.number().int().default(0), app_id: z.string().uuid().optional() }), req);
  const recorded = await recordUsage(usage);
  res.json({ recorded });
}));

router.get('/usage', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const { date } = req.query;
  const daily = await getDailyUsage(req.auth.userId, String(date));
  res.json({ daily });
}));

router.get('/usage/summary', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const { month } = req.query;
  const monthly = await getMonthlyUsage(req.auth.userId, String(month));
  res.json({ monthly });
}));

router.post('/budget', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const { mbPerDay, resetDay } = req.body || {};
  const { exceeded, currentUsageMb, exceededAt } = await setDataBudget(req.auth.userId, mbPerDay, resetDay || 1);
  res.json({ exceeded, currentUsageMb, exceededAt, mbPerDay, resetDay });
}));

router.get('/consensus/forecast', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const { days } = req.query;
  const forecast = await getConsumptionForecast(req.auth.userId, days ? parseInt(days) : 7);
  res.json({ forecast });
}));

export default router;
