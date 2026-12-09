import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { registerDeviceSchema, registerNonceSchema, registerDevice, listDevices, revokeDevice, createNonce } from '../services/devices.service.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const deviceLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

// 1) Request a nonce + device-registration status page (GET for convenience, POST for nonce)
router.post('/nonce', asyncHandler(async (req, res) => {
  // allow unauth nonce issuance (must bind later); also allow authenticated user
  const { userId } = req.auth || { userId: null };
  const nonce = createNonce();
  res.json({ nonce, expiresIn: Number(process.env.NONCE_TTL_SECONDS || 300) });
}));

// 2) Register a device (binds to authenticated user with PoP proof)
router.post('', deviceLimiter, requireAuth, asyncHandler(async (req, res) => {
  const body = parseBody(registerDeviceSchema, req);
  const result = await registerDevice({ userId: req.auth.userId, body });
  res.json({ device: result.device, publicKey: result.publicKey });
}));

// 3) List devices for a user
router.get('', deviceLimiter, requireAuth, asyncHandler(async (req, res) => {
  const devices = await listDevices({ userId: req.auth.userId });
  res.json({ devices });
}));

// 4) Revoke a device
router.post('/:deviceId/revoke', deviceLimiter, requireAuth, asyncHandler(async (req, res) => {
  const { deviceId } = req.params;
  const result = await revokeDevice({ userId: req.auth.userId, deviceId });
  res.json({ device: result });
}));

export default router;
