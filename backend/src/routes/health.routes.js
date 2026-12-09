import { Router } from 'express';
import { dbHealth } from '../config/db.js';

const router = Router();

// Liveness: process is up.
router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'nexora-control-plane',
    role: 'control-plane',
    dataPlane: 'not-handled-here',
    time: new Date().toISOString(),
  });
});

// Readiness: dependencies reachable.
router.get('/ready', async (_req, res) => {
  const db = await dbHealth();
  const ready = db.ok;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'degraded',
    checks: { db },
    time: new Date().toISOString(),
  });
});

export default router;
