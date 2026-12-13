import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { listServerLocations, getRecommendedServer, updateServerHealth, assignGateway, releaseGateway, listGateways } from '../services/servers.service.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, loadUserRole } from '../middleware/admin.js';
import { env } from '../config/env.js';

const router = Router();
const serverLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

async function withRole(req) {
  req.auth.role = await loadUserRole(req.auth.userId).catch(() => 'user');
  return req.auth;
}

router.get('/locations', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const locations = await listServerLocations();
  res.json({ locations });
}));

router.get('/recommended', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const auth = await withRole(req);
  const { mode, region, ownership, gatewayId } = req.query;
  const server = await getRecommendedServer(String(mode || 'everyday'), region, {
    agentEligible: true,
    heartbeatMaxAgeSeconds: env.gateway.heartbeatMaxAgeSeconds,
    userId: auth.userId,
    role: auth.role,
    ownership: ownership === 'managed' || ownership === 'private' ? ownership : 'auto',
    gatewayId: gatewayId ? String(gatewayId) : undefined,
  });
  res.json({ server });
}));

router.get('/', requireAuth, serverLimiter, asyncHandler(async (req, res) => {
  const auth = await withRole(req);
  const gateways = await listGateways(auth.userId, auth.role);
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
  const auth = await withRole(req);
  const { entryServerId, exitServerId, deviceId } = req.body || {};
  if (!entryServerId || !exitServerId || !deviceId) {
    return res.status(400).json({ error: { code: 'MISSING_PARAMS', message: 'entryServerId, exitServerId, deviceId required' } });
  }
  const assignment = await assignGateway(entryServerId, exitServerId, deviceId, auth.userId, {role: auth.role});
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
