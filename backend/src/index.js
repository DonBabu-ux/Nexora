import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { env, assertSafeConfig } from './config/env.js';
import routes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errors.js';
import { startGatewayProvisioningJob } from './jobs/gatewayProvisioning.job.js';

assertSafeConfig();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Frontend is the React Native mobile app (mobile/). No web HTML served by API.

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'"],
      "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
      "img-src": ["'self'", "data:", "https:"],
      "connect-src": ["'self'", "https://api.paystack.co"],
      "frame-ancestors": ["'none'"],
      "base-uri": ["'self'"],
      "form-action": ["'self'"],
    },
  },
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginOpenerPolicy: { policy: 'same-origin' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
}));
// Gateway-agent sync reports can carry the full peer list; give that path a
// larger limit (its payloads are schema-validated downstream). Registered
// first so the global parser below skips already-parsed bodies.
app.use('/api/v1/gateway-agent/', express.json({
  limit: '4mb',
  verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); },
}));
app.use(express.json({
  limit: '128kb',
  verify: (req, _res, buf) => {
    // Preserve raw body for signature verification where the signature covers
    // the exact bytes received (Paystack webhooks, gateway-agent HMAC).
    if (req.originalUrl && (
      req.originalUrl.startsWith('/api/v1/payments/webhook/') ||
      req.originalUrl.startsWith('/api/v1/gateway-agent/')
    )) {
      req.rawBody = buf.toString('utf8');
    }
  },
}));
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true); // native/mobile/CLI
    if (env.corsOrigins.length === 0) return cb(null, true); // safe default for mobile-only API; tighten via CORS_ORIGINS
    if (env.corsOrigins.includes('*')) return cb(null, true);
    return cb(null, env.corsOrigins.includes(origin));
  },
}));
app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
}));

app.use(routes);

app.use(notFound);
app.use(errorHandler);

const isVercel = Boolean(process.env.VERCEL);
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (!isVercel && isMain) {
  const server = app.listen(env.port, env.host, () => {
    console.log(`[nexora] control-plane listening on http://${env.host}:${env.port} (${env.nodeEnv})`);
    console.log('[nexora] NOTE: control plane does NOT carry user VPN traffic.');
    startGatewayProvisioningJob();
  });

  function shutdown(signal) {
    console.log(`[nexora] ${signal} received, shutting down`);
    server.close(() => process.exit(0));
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

// Vercel serverless: no long-lived process, no background job. DB must be
// reachable from Vercel (set DB_* / DATABASE_URL env vars in Vercel project).

export default app;
