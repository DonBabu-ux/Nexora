import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { registerDeviceSchema, registerDevice, listDevices, revokeDevice, issueNonce } from '../services/devices.service.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const deviceLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

// 1) Issue a single-use registration nonce bound to the authenticated user.
// Registration is an authenticated, device-binding operation: the nonce is
// stored server-side keyed by userId (issueNonce) and consumed exactly once
// by registerDevice. An unbound/unauthenticated nonce could never be consumed.
router.post('/nonce', deviceLimiter, requireAuth, asyncHandler(async (req, res) => {
  const { nonce, expiresInSeconds } = await issueNonce(req.auth.userId);
  res.json({ nonce, expiresIn: expiresInSeconds, expiresInSeconds });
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
