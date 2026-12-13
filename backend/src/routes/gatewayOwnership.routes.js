import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {asyncHandler} from '../middleware/errors.js';
import {parseBody} from '../utils/validate.js';
import {requireAuth} from '../middleware/auth.js';
import {requireRole} from '../middleware/admin.js';
import {auditLog} from '../utils/audit.js';
import {z} from 'zod';
import {
  createPrivateGatewaySchema,
  updatePrivateGatewaySchema,
  createPrivateGateway,
  listPrivateGateways,
  getPrivateGateway,
  updatePrivateGateway,
  rotateEnrollment,
  suspendPrivateGateway,
  revokePrivateGateway,
  rotatePrivateGatewayCredential,
  revokePrivateGatewayCredential,
} from '../services/gatewayOwnership.service.js';
import {
  createExitSchema,
  listGatewayExits,
  createGatewayExit,
  setGatewayExitStatus,
} from '../services/gatewayExits.service.js';
import {ensureGatewayLink, getGatewayLink, revokeGatewayLink} from '../services/gatewayLinks.service.js';

// User-facing RouteShift gateway management. Mounted at /api/v1/gateways.
// Private gateways are owner-scoped (404 for other users); enrolment and
// credential secrets are returned exactly once and never logged.
const router = Router();
const limiter = rateLimit({windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false});

async function audit(req, action, targetId, details = {}) {
  await auditLog({
    actorUserId: req.auth.userId, actorRole: req.auth.role || null,
    action, targetType: 'gateway', targetId, details, ip: req.ip,
  }).catch(() => {});
}

router.post('/private', requireAuth, limiter, asyncHandler(async (req, res) => {
  const body = parseBody(createPrivateGatewaySchema, req);
  const result = await createPrivateGateway(req.auth.userId, body);
  await audit(req, 'gateway.private_created', result.gateway.id, {displayName: result.gateway.displayName});
  res.status(201).json(result);
}));

router.get('/private', requireAuth, limiter, asyncHandler(async (req, res) => {
  const gateways = await listPrivateGateways(req.auth.userId);
  res.json({gateways});
}));

router.get('/private/:id', requireAuth, limiter, asyncHandler(async (req, res) => {
  const gateway = await getPrivateGateway(req.auth.userId, req.params.id, {role: req.auth.role});
  res.json({gateway});
}));

router.patch('/private/:id', requireAuth, limiter, asyncHandler(async (req, res) => {
  const body = parseBody(updatePrivateGatewaySchema, req);
  const gateway = await updatePrivateGateway(req.auth.userId, req.params.id, body, {role: req.auth.role});
  await audit(req, 'gateway.private_updated', gateway.id, {fields: Object.keys(body)});
  res.json({gateway});
}));

router.post('/private/:id/enrolment/rotate', requireAuth, limiter, asyncHandler(async (req, res) => {
  const result = await rotateEnrollment(req.auth.userId, req.params.id, {role: req.auth.role});
  await audit(req, 'gateway.enrolment_rotated', req.params.id);
  res.json(result);
}));

router.post('/private/:id/suspend', requireAuth, limiter, asyncHandler(async (req, res) => {
  const gateway = await suspendPrivateGateway(req.auth.userId, req.params.id, {role: req.auth.role});
  await audit(req, 'gateway.suspended', gateway.id);
  res.json({gateway});
}));

router.delete('/private/:id', requireAuth, limiter, asyncHandler(async (req, res) => {
  const result = await revokePrivateGateway(req.auth.userId, req.params.id, {role: req.auth.role});
  await audit(req, 'gateway.revoked', req.params.id, result);
  res.json(result);
}));

router.post('/private/:id/credentials', requireAuth, limiter, asyncHandler(async (req, res) => {
  const body = parseBody(z.object({label: z.string().max(128).optional()}).strict(), req);
  const result = await rotatePrivateGatewayCredential(req.auth.userId, req.params.id, {label: body.label});
  await audit(req, 'gateway.credential_rotated', req.params.id, {credentialId: result.credential.id});
  res.status(201).json(result);
}));

router.post('/private/:id/credentials/:credentialId/revoke', requireAuth, limiter, asyncHandler(async (req, res) => {
  const result = await revokePrivateGatewayCredential(req.auth.userId, req.params.id, req.params.credentialId);
  await audit(req, 'gateway.credential_revoked', req.params.id, {credentialId: req.params.credentialId});
  res.json({credential: result});
}));

// --- ISP exits (Phase 5) ---
router.get('/:gatewayId/exits', requireAuth, limiter, asyncHandler(async (req, res) => {
  const exits = await listGatewayExits(req.params.gatewayId, {userId: req.auth.userId, role: req.auth.role});
  res.json({exits});
}));

router.post('/:gatewayId/exits', requireAuth, limiter, asyncHandler(async (req, res) => {
  const body = parseBody(createExitSchema, req);
  const exit = await createGatewayExit(req.auth.userId, req.params.gatewayId, body, {role: req.auth.role});
  await audit(req, 'gateway.exit_created', req.params.gatewayId, {exitId: exit.id, label: exit.label});
  res.status(201).json({exit});
}));

router.patch('/:gatewayId/exits/:exitId/status', requireAuth, limiter, asyncHandler(async (req, res) => {
  const body = parseBody(z.object({status: z.enum(['active', 'draining', 'offline'])}).strict(), req);
  const exit = await setGatewayExitStatus(req.auth.userId, req.params.gatewayId, req.params.exitId, body.status, {role: req.auth.role});
  await audit(req, 'gateway.exit_status_changed', req.params.gatewayId, {exitId: exit.id, status: body.status});
  res.json({exit});
}));

// --- Multi-hop links (Phase 6; operator-managed establishment) ---
router.post('/links/ensure', requireAuth, requireRole('operator'), limiter, asyncHandler(async (req, res) => {
  const body = parseBody(z.object({
    entryGatewayId: z.string().min(1).max(64),
    exitGatewayId: z.string().min(1).max(64),
  }).strict(), req);
  const link = await ensureGatewayLink(body.entryGatewayId, body.exitGatewayId);
  await audit(req, 'gateway.link_ensured', link.id, {entryServerId: body.entryGatewayId, exitServerId: body.exitGatewayId, status: link.status});
  res.json({link});
}));

router.get('/links', requireAuth, requireRole('operator'), limiter, asyncHandler(async (req, res) => {
  const {entryGatewayId, exitGatewayId} = req.query;
  if (!entryGatewayId || !exitGatewayId) {
    return res.status(400).json({error: {code: 'MISSING_PARAMS', message: 'entryGatewayId and exitGatewayId required'}});
  }
  const link = await getGatewayLink(String(entryGatewayId), String(exitGatewayId));
  res.json({link});
}));

router.post('/links/revoke', requireAuth, requireRole('admin'), limiter, asyncHandler(async (req, res) => {
  const body = parseBody(z.object({
    entryGatewayId: z.string().min(1).max(64),
    exitGatewayId: z.string().min(1).max(64),
  }).strict(), req);
  const result = await revokeGatewayLink(body.entryGatewayId, body.exitGatewayId);
  await audit(req, 'gateway.link_revoked', result.linkId, {entryServerId: body.entryGatewayId, exitServerId: body.exitGatewayId});
  res.json(result);
}));

export default router;
