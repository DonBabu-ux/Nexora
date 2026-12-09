import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env, assertSafeConfig } from './config/env.js';
import routes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errors.js';

assertSafeConfig();

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '128kb' }));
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

app.use(routes);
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
