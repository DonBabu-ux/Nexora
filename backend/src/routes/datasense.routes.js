import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {asyncHandler} from '../middleware/errors.js';
import {parseBody} from '../utils/validate.js';
import {recordUsage, getDailyUsage, getMonthlyUsage, setDataBudget, getConsumptionForecast, usageSchema} from '../services/datasense.service.js';
import {requireAuth} from '../middleware/auth.js';

const router = Router();
const dataLimiter = rateLimit({windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false});

router.post('/usage', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const usage = parseBody(usageSchema, req);
  const recorded = await recordUsage({userId: req.auth.userId, ...usage});
  res.json({recorded});
}));

router.get('/usage', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const daily = await getDailyUsage(req.auth.userId, req.query.date ? String(req.query.date) : undefined);
  res.json({daily});
}));

router.get('/usage/summary', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const monthly = await getMonthlyUsage(req.auth.userId, req.query.month ? String(req.query.month) : undefined);
  res.json({monthly});
}));

router.post('/budget', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const {mbPerDay} = req.body || {};
  const result = await setDataBudget(req.auth.userId, mbPerDay);
  res.json({...result, mbPerDay: result.mb_per_day});
}));

router.get('/consensus/forecast', requireAuth, dataLimiter, asyncHandler(async (req, res) => {
  const {days} = req.query;
  const forecast = await getConsumptionForecast(req.auth.userId, days ? parseInt(days) : 7);
  res.json({forecast});
}));

export default router;
