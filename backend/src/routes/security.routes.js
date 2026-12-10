import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {asyncHandler} from '../middleware/errors.js';
import {runSecurityDiagnostics, validateMode, modeToPolicy} from '../services/security.service.js';
import {getNetworkStatus, getNetworkPreferences, updateNetworkPreferences} from '../services/network.service.js';
import {requireAuth} from '../middleware/auth.js';

const router = Router();
const securityLimiter = rateLimit({windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false});

router.post('/diagnostics', requireAuth, securityLimiter, asyncHandler(async (req, res) => {
  // Server-derived only: client-supplied tunnelState claims are ignored.
  const diagnostics = await runSecurityDiagnostics(req.auth.userId);
  res.json(diagnostics);
}));

router.post('/mode', requireAuth, securityLimiter, asyncHandler(async (req, res) => {
  const {mode} = req.body || {};
  validateMode(mode);
  await updateNetworkPreferences(req.auth.userId, {mode});
  const policy = modeToPolicy(mode);
  res.json({mode, policy});
}));

router.get('/status', requireAuth, securityLimiter, asyncHandler(async (req, res) => {
  const [prefs, net] = await Promise.all([
    getNetworkPreferences(req.auth.userId),
    getNetworkStatus(req.auth.userId),
  ]);
  res.json({
    mode: prefs.mode,
    tunnelState: net.tunnelState,
    provisioned: net.provisioned,
    assignmentStatus: net.assignmentStatus,
    leakProtection: 'not_run',
    threatFiltering: 'not_run',
  });
}));

export default router;
