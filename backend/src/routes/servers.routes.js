import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { listServerLocations, getRecommendedServer, updateServerHealth, assignGateway, releaseGateway, listGateways } from '../services/servers.service.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/admin.js';

const router = Router();
const serverLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.get('/locations', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const locations = await listServerLocations();
  res.json({ locations });
}));

router.get('/recommended', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const { mode, region } = req.query;
  const server = await getRecommendedServer(String(mode), region);
  res.json({ server });
}));

router.get('/', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const gateways = await listGateways();
  res.json({gateways});
}));

// Gateway health mutation is operator-only: regular users must not be able
// to flip gateway status. (Agents use their signed heartbeat endpoint.)
router.post('/health', requireAuth, requireRole('operator'), serverLimiter, asyncHandler(async (req, res) => {
  const { serverId, health } = req.body || {};
  if (!serverId) {
    return res.status(400).json({ error: { code: 'MISSING_PARAMS', message: 'serverId required' } });
  }
  const updated = await updateServerHealth(serverId, health);
  res.json({ updated, serverId });
}));

router.post('/assign', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const { entryServerId, exitServerId, deviceId } = req.body || {};
  if (!entryServerId || !exitServerId || !deviceId) {
    return res.status(400).json({ error: { code: 'MISSING_PARAMS', message: 'entryServerId, exitServerId, deviceId required' } });
  }
  const assignment = await assignGateway(entryServerId, exitServerId, deviceId, req.auth.userId);
  res.json({ assignment });
}));

router.post('/release', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const { assignmentId } = req.body || {};
  if (!assignmentId) {
    return res.status(400).json({ error: { code: 'MISSING_PARAMS', message: 'assignmentId required' } });
  }
  const released = await releaseGateway(assignmentId, req.auth.userId);
  res.json({ released, assignmentId });
}));

export default router;
