import { Router } from 'express';
import health from './health.js';
import auth from '../modules/auth/routes.js';
import devices from '../modules/devices/routes.js';
import servers from '../modules/servers/routes.js';
import connections from '../modules/connections/routes.js';
import network from '../modules/network/routes.js';
import security from '../modules/security/routes.js';
import usage from '../modules/usage/routes.js';
import geoshift from '../modules/geoshift/routes.js';
import subscriptions from '../modules/subscriptions/routes.js';
import admin from '../modules/admin/routes.js';
import payments from '../modules/payments/routes.js';
import monitoring from '../modules/monitoring/routes.js';
import legal from '../modules/legal/routes.js';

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
router.use('/api/v1', subscriptions); // /plans, /subscriptions/*
router.use('/api/v1', payments);      // /payments/*
router.use('/api/v1/admin', admin);
router.use('/api/v1/monitoring', monitoring);
router.use('/api/v1/legal', legal);

export default router;
