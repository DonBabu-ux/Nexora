import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../../middleware/errors.js';
import { parseBody } from '../../utils/validate.js';
import { registerTrustedDevice, sendPrivateMessage, getDeviceStatus, createPrivateNetwork, listPrivateNetworks, addMemberToNetwork } from './service.js';
import { requireAuth } from '../../middleware/auth.js';

const router = Router();
const privLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

router.post('/trusted-devices', requireAuth, privLimiter, asyncHandler(async (req, res) => {
  const { target_device_id, mesh_public_key } = req.body || {};
  if (!target_device_id || !mesh_public_key) {
    return res.status(400).json({ error: { code: 'MISSING_PARAMS', message: 'target_device_id and mesh_public_key required' } });
  }
  const result = await registerTrustedDevice({ owner_user_id: req.auth.userId, target_device_id, mesh_public_key });
  res.json(result);
}));

router.post('/private-messages', requireAuth, privLimiter, asyncHandler(async (req, res) => {
  const { to_device_id, encrypted_payload } = req.body || {};
  if (!to_device_id || !encrypted_payload) {
    return res.status(400).json({ error: { code: 'MISSING_PARAMS', message: 'to_device_id and encrypted_payload required' } });
  }
  const result = await sendPrivateMessage({ network_id: req.auth.userId, from_device_id: req.auth.userId, to_device_id, encrypted_payload });
  res.json(result);
}));

router.get('/device-status/:deviceId', requireAuth, privLimiter, asyncHandler(async (req, res) => {
  const status = await getDeviceStatus(req.params.deviceId);
  res.json({ status });
}));

router.get('/private-networks', requireAuth, privLimiter, asyncHandler(async (req, res) => {
  const result = await listPrivateNetworks(req.auth.userId);
  res.json(result);
});

router.post('/networks', requireAuth, privLimiter, asyncHandler(async (req, res) => {
  const { networkName } = req.body || {};
  const result = await createPrivateNetwork(req.auth.userId, networkName || 'My Private Network');
  res.json(result);
});

router.post('/networks/:networkId/member', requireAuth, privLimiter, asyncHandler(async (req, res) => {
  const { deviceId } = req.body || {};
  const result = await addMemberToNetwork(req.params.networkId, deviceId);
  res.json(result);
});

export default router;
