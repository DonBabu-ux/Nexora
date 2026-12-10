import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { getNetworkStatus, getNetworkRecommendations, updateNetworkPreferences, networkPreferencesSchema } from '../services/network.service.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const netLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.get('/status', requireAuth, netLimiter, asyncHandler(async (req, res) => {
  const status = await getNetworkStatus(req.auth.userId);
  res.json(status);
}));

router.get('/recommendations', requireAuth, netLimiter, asyncHandler(async (req, res) => {
  const { mode, preferredCountry } = req.query;
  const recommendations = await getNetworkRecommendations(mode, preferredCountry);
  res.json({ recommendations });
}));

router.post('/preferences', requireAuth, netLimiter, asyncHandler(async (req, res) => {
  const preferences = parseBody(networkPreferencesSchema, req);
  const result = await updateNetworkPreferences(req.auth.userId, preferences);
  res.json({ result });
}));

export default router;
