import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../../middleware/errors.js';
import { parseBody } from '../../utils/validate.js';
import { getNetworkStatus, getNetworkRecommendations, setConnectionPreferences } from './service.js';
import { requireAuth } from '../../middleware/auth.js';

const router = Router();
const netLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.status('/status', requireAuth, netLimiter, asyncHandler(async (req, res) => {
  const status = await getNetworkStatus();
  res.json(status);
}));

router.get('/recommendations', requireAuth, netLimiter, asyncHandler(async (req, res) => {
  const { mode, preferredCountry } = req.query;
  const recommendations = await getNetworkRecommendations(mode as string, preferredCountry as string);
  res.json({ recommendations });
}));

router.post('/preferences', requireAuth, netLimiter, asyncHandler(async (req, res) => {
  const preferences = parseBody(networkPreferencesSchema, req);
  const result = await setConnectionPreferences(preferences);
  res.json({ result });
}));

export default router;
