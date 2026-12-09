import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../middleware/errors.js';
import { parseBody } from '../utils/validate.js';
import { runSecurityDiagnostics, validateMode, modeToPolicy } from '../services/security.service.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const securityLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.post('/diagnostics', requireAuth, securityLimiter, asyncHandler(async (req, res) => {
  const { tunnelState, dnsResolverInfo } = req.body || {};
  const diagnostics = await runSecurityDiagnostics(tunnelState, dnsResolverInfo);
  res.json(diagnostics);
}));

router.post('/mode', requireAuth, securityLimiter, asyncHandler(async (req, res) => {
  const { mode } = req.body || {};
  validateMode(mode);
  const policy = modeToPolicy(mode);
  res.json({ mode, policy });
}));

router.get('/status', requireAuth, securityLimiter, asyncHandler(async (req, res) => {
  // Return current security posture summary
  res.json({
    mode: 'everyday', // would come from user settings
    tunnelState: 'DISCONNECTED', // would come from VPN service state
    leakProtection: true,
    threatFiltering: true
  });
}));

export default router;
