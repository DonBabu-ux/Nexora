import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env, assertSafeConfig } from './config/env.js';
import routes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errors.js';

assertSafeConfig();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendCandidates = [
  path.resolve(__dirname, '../../frontend'), // repo layout
  path.resolve(__dirname, '../frontend'),    // docker layout
  path.resolve(process.cwd(), 'frontend'),
];
const frontendDir = frontendCandidates.find((p) => fs.existsSync(path.join(p, 'index.html'))) || frontendCandidates[0];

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
app.use(express.json({
  limit: '128kb',
  verify: (req, _res, buf) => {
    // Preserve raw body for webhook signature verification (Paystack HMAC).
    if (req.originalUrl && req.originalUrl.startsWith('/api/v1/payments/webhook/')) {
      req.rawBody = buf.toString('utf8');
    }
  },
}));
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true); // native/mobile/CLI
    if (env.corsOrigins.length === 0) return cb(null, false);
    return cb(null, env.corsOrigins.includes(origin));
  },
}));
app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
}));

// Serve frontend (static) - same origin as API
app.use(express.static(frontendDir, { extensions: ['html'] }));

app.use(routes);

// Frontend SPA-ish fallback (non-API routes only)
app.get(/^\/(?!api\/).*/, (req, res, next) => {
  if (req.method !== 'GET') return next();
  res.sendFile(path.join(frontendDir, 'index.html'));
});

app.use(notFound);
app.use(errorHandler);

const server = app.listen(env.port, env.host, () => {
  console.log(`[nexora] control-plane listening on http://${env.host}:${env.port} (${env.nodeEnv})`);
  console.log('[nexora] NOTE: control plane does NOT carry user VPN traffic.');
});

function shutdown(signal) {
  console.log(`[nexora] ${signal} received, shutting down`);
  server.close(() => process.exit(0));
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
