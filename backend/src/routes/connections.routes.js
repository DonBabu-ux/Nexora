import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { connect, disconnect } from '../controllers/connections.controller.js';

const router = Router();
router.post('/connect', requireAuth, connect);
router.post('/disconnect', requireAuth, disconnect);
router.post('/:sessionId/disconnect', requireAuth, disconnect);
export default router;
