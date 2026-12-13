import { Router } from 'express';
import health from './health.routes.js';
import auth from './auth.routes.js';
import devices from './devices.routes.js';
import servers from './servers.routes.js';
import connections from './connections.routes.js';
import network from './network.routes.js';
import security from './security.routes.js';
import usage from './usage.routes.js';
import geoshift from './geoshift.routes.js';
import subscriptions from './subscriptions.routes.js';
import admin from './admin.routes.js';
import payments from './payments.routes.js';
import monitoring from './monitoring.routes.js';
import legal from './legal.routes.js';
import datasense from './datasense.routes.js';
import privatosphere from './privatosphere.routes.js';
import gatewaysAdmin from './gateways.routes.js';
import gatewayAgent from './gatewayAgent.routes.js';
import gatewayOwnership from './gatewayOwnership.routes.js';

const router = Router();

router.use(health);
router.use('/api/v1/auth', auth);
router.use('/api/v1/devices', devices);
router.use('/api/v1/servers', servers);
router.use('/api/v1/connections', connections);
router.use('/api/v1/network', network);
router.use('/api/v1/security', security);
router.use('/api/v1/usage', usage);
router.use('/api/v1/geoshift', geoshift);
router.use('/api/v1/datasense', datasense);
router.use('/api/v1/privatosphere', privatosphere);
router.use('/api/v1', subscriptions); // /plans, /subscriptions/*
router.use('/api/v1', payments);      // /payments/*
router.use('/api/v1/admin/gateways', gatewaysAdmin);
router.use('/api/v1/gateways', gatewayOwnership);
router.use('/api/v1/gateway-agent/v1', gatewayAgent);
router.use('/api/v1/admin', admin);
router.use('/api/v1/monitoring', monitoring);
router.use('/api/v1/legal', legal);

export default router;
