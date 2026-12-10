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

// Agent-facing API. Mounted at /api/v1/gateway-agent/v1.
// Every route requires a verified per-gateway HMAC credential
// (see middleware/gatewayAgentAuth.js); req.gateway.serverId is the ONLY
// trusted gateway identity. No user-JWT routes live here.
const router = Router();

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
