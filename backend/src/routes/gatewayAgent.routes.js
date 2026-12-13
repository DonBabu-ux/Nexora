import {Router} from 'express';
import {asyncHandler} from '../middleware/errors.js';
import {parseBody} from '../utils/validate.js';
import {requireGatewayAuth} from '../middleware/gatewayAgentAuth.js';
import {
  registerGatewaySchema,
  heartbeatSchema,
  ackOperationSchema,
  syncPeersSchema,
  reportStatusSchema,
} from '../validators/gateway.validator.js';
import {pullNextOperation, handleOperationAck} from '../services/gatewayProvisioning.service.js';
import {registerGateway, recordHeartbeat, applySyncReport, reportStatus} from '../services/gatewaySync.service.js';
import {enrolSchema, consumeEnrollment} from '../services/gatewayOwnership.service.js';
import rateLimit from 'express-rate-limit';

// Agent-facing API. Mounted at /api/v1/gateway-agent/v1.
// Every route requires a verified per-gateway HMAC credential
// (see middleware/gatewayAgentAuth.js); req.gateway.serverId is the ONLY
// trusted gateway identity. No user-JWT routes live here.
const router = Router();

// One-time enrolment exchange (RouteShift Phase 4). Deliberately registered
// BEFORE requireGatewayAuth: the agent has no credential yet. Authentication
// is the hashed single-use enrolment secret + Ed25519 enrolment signature.
// HTTPS-only in production is enforced by deployment (and the agent refuses
// cleartext enrolment off-loopback).
const enrolLimiter = rateLimit({windowMs: 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false});
router.post('/enrol', enrolLimiter, asyncHandler(async (req, res) => {
  const body = parseBody(enrolSchema, req);
  const result = await consumeEnrollment(body);
  res.status(201).json({operation: 'ENROLL', ...result});
}));

router.use(requireGatewayAuth);

router.post('/register', asyncHandler(async (req, res) => {
  const body = parseBody(registerGatewaySchema, req);
  const result = await registerGateway({serverId: req.gateway.serverId, ...body});
  res.json({operation: 'REGISTER_GATEWAY', ...result});
}));

router.post('/heartbeat', asyncHandler(async (req, res) => {
  const body = parseBody(heartbeatSchema, req);
  const result = await recordHeartbeat({serverId: req.gateway.serverId, ...body});
  res.json({operation: 'HEARTBEAT', ...result});
}));

router.get('/operations/next', asyncHandler(async (req, res) => {
  const operation = await pullNextOperation(req.gateway.serverId);
  res.json({operation});
}));

router.post('/operations/:operationId/ack', asyncHandler(async (req, res) => {
  const body = parseBody(ackOperationSchema, req);
  const result = await handleOperationAck({
    serverId: req.gateway.serverId,
    operationId: req.params.operationId,
    result: body.result,
    errorCode: body.errorCode,
    errorMessage: body.errorMessage,
  });
  res.json({operation: 'ACK', operationId: req.params.operationId, ...result});
}));

router.post('/sync', asyncHandler(async (req, res) => {
  const body = parseBody(syncPeersSchema, req);
  const result = await applySyncReport({serverId: req.gateway.serverId, ...body});
  res.json({
    operation: 'SYNC_PEERS',
    syncRunId: result.syncRunId,
    peersReported: result.peersReported,
    peersDesired: result.peersDesired,
    repairsQueued: result.repairsQueued,
    unknownPeers: result.unknownPeers,
  });
}));

router.post('/status', asyncHandler(async (req, res) => {
  const body = parseBody(reportStatusSchema, req);
  const result = await reportStatus({serverId: req.gateway.serverId, ...body});
  res.json({
    operation: 'REPORT_STATUS',
    ok: result.heartbeat.ok,
    syncRunId: result.sync?.syncRunId || null,
    repairsQueued: result.sync?.repairsQueued || 0,
    unknownPeers: result.sync?.unknownPeers || 0,
  });
}));

export default router;
