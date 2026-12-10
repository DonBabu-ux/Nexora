import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errors.js';
import { listTrustedDevices, registerTrustedDevice, createPrivateNetwork, getPrivateNetwork, removeTrustedDevice } from '../services/privatosphere.service.js';

const router = Router();

router.get('/trusted-devices', requireAuth, asyncHandler(async (req, res) => {
  res.json({ items: await listTrustedDevices(req.auth.userId) });
}));

router.post('/trusted-devices', requireAuth, asyncHandler(async (req, res) => {
  const { target_device_id, mesh_public_key } = req.body || {};
  if (!target_device_id || !mesh_public_key) return res.status(400).json({ error: { code: 'MISSING_PARAMS', message: 'target_device_id and mesh_public_key required' } });
  res.json(await registerTrustedDevice({ owner_user_id: req.auth.userId, target_device_id, mesh_public_key }));
}));

router.delete('/trusted-devices/:deviceId', requireAuth, asyncHandler(async (req, res) => {
  res.json(await removeTrustedDevice(req.auth.userId, req.params.deviceId));
}));

router.get('/network', requireAuth, asyncHandler(async (req, res) => {
  res.json({ network: await getPrivateNetwork(req.auth.userId) });
}));

router.post('/network', requireAuth, asyncHandler(async (req, res) => {
  const { networkName } = req.body || {};
  res.status(201).json(await createPrivateNetwork(req.auth.userId, networkName || 'My Private Network'));
}));

export default router;
