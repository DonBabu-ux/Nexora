import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {asyncHandler} from '../middleware/errors.js';
import {parseBody} from '../utils/validate.js';
import {requireAuth} from '../middleware/auth.js';
import {recordUsage, getDailyUsage, getMonthlyUsage, getDataBudget, usageSchema} from '../services/datasense.service.js';

// Usage API backed by the real datasense persistence (vpn_usage).
// Distinct from /datasense/* convenience routes; both share the same store.
const router = Router();
const limiter = rateLimit({windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false});

router.post('/record', requireAuth, limiter, asyncHandler(async (req, res) => {
  const usage = parseBody(usageSchema, req);
  const recorded = await recordUsage({userId: req.auth.userId, ...usage});
  res.json({recorded});
}));

router.get('/daily', requireAuth, limiter, asyncHandler(async (req, res) => {
  res.json({daily: await getDailyUsage(req.auth.userId, req.query.date ? String(req.query.date) : undefined)});
}));

router.get('/monthly', requireAuth, limiter, asyncHandler(async (req, res) => {
  res.json({monthly: await getMonthlyUsage(req.auth.userId, req.query.month ? String(req.query.month) : undefined)});
}));

router.get('/budget', requireAuth, limiter, asyncHandler(async (req, res) => {
  res.json({budget: await getDataBudget(req.auth.userId)});
}));

export default router;
