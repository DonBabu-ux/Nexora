import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {asyncHandler} from '../middleware/errors.js';
import {parseBody} from '../utils/validate.js';
import {requireAuth} from '../middleware/auth.js';
import {requireRole} from '../middleware/admin.js';
import {getPool} from '../config/db.js';
import {auditLog} from '../utils/audit.js';
import {createCredentialSchema} from '../validators/gateway.validator.js';
import {
  createGatewayCredential,
  listGatewayCredentials,
  revokeGatewayCredential,
} from '../services/gatewayProvisioning.service.js';

// Admin/operator gateway management. Mounted at /api/v1/admin/gateways.
// Credential creation is admin-only; the raw secret is returned exactly
// once in the creation response and never stored or listed afterwards.
const router = Router();
const limiter = rateLimit({windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false});

router.post('/:serverId/credentials', requireAuth, requireRole('admin'), limiter, asyncHandler(async (req, res) => {
  const body = parseBody(createCredentialSchema, req);
  const result = await createGatewayCredential({serverId: req.params.serverId, label: body.label});
  await auditLog({
    actorUserId: req.auth.userId, actorRole: req.auth.role,
    action: 'gateway.credential_created', targetType: 'gateway', targetId: req.params.serverId,
    details: {credentialId: result.credential.id, label: body.label || null}, ip: req.ip,
  });
  res.status(201).json({...result, secretNote: 'Store this secret in the gateway agent environment (GATEWAY_SECRET) now; it will not be shown again.'});
}));

router.get('/:serverId/credentials', requireAuth, requireRole('operator'), limiter, asyncHandler(async (req, res) => {
  const credentials = await listGatewayCredentials(req.params.serverId);
  res.json({credentials});
}));

router.post('/:serverId/credentials/:credentialId/revoke', requireAuth, requireRole('admin'), limiter, asyncHandler(async (req, res) => {
  const result = await revokeGatewayCredential({serverId: req.params.serverId, credentialId: req.params.credentialId});
  await auditLog({
    actorUserId: req.auth.userId, actorRole: req.auth.role,
    action: 'gateway.credential_revoked', targetType: 'gateway', targetId: req.params.serverId,
    details: {credentialId: req.params.credentialId}, ip: req.ip,
  });
  res.json({credential: result});
}));

router.get('/:serverId/assignments', requireAuth, requireRole('operator'), limiter, asyncHandler(async (req, res) => {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT a.id, a.user_id, a.device_id, a.public_key, a.tunnel_address, a.status, a.operation_id, a.last_error, a.created_at, a.updated_at
     FROM gateway_peer_assignments a WHERE a.server_id = ? ORDER BY a.created_at DESC LIMIT 100`,
    [req.params.serverId],
  );
  res.json({assignments: rows});
}));

router.get('/:serverId/operations', requireAuth, requireRole('operator'), limiter, asyncHandler(async (req, res) => {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT id, assignment_id, type, status, attempts, last_error, created_at, dispatched_at, acked_at, expires_at
     FROM gateway_operations WHERE server_id = ? ORDER BY created_at DESC LIMIT 100`,
    [req.params.serverId],
  );
  res.json({operations: rows});
}));

export default router;
