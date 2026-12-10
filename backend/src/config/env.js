import 'dotenv/config';

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 3000),
  host: process.env.HOST || '127.0.0.1',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'nexora',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'nexora',
  },
  redisUrl: process.env.REDIS_URL || '',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-me',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-me',
    accessTtlSeconds: num(process.env.JWT_ACCESS_TTL_SECONDS, 900),
    refreshTtlDays: num(process.env.JWT_REFRESH_TTL_DAYS, 30),
  },
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  gateway: {
    // 'agent' (default): require a provisioned peer via the gateway agent
    // before returning tunnel config. 'template': legacy behaviour (config
    // template from a configured server row, no agent) — migration/dev aid.
    provisioningMode: (process.env.GATEWAY_PROVISIONING_MODE || 'agent').toLowerCase(),
    provisionTimeoutMs: num(process.env.GATEWAY_PROVISION_TIMEOUT_MS, 15000),
    provisionPollMs: num(process.env.GATEWAY_PROVISION_POLL_MS, 500),
    heartbeatMaxAgeSeconds: num(process.env.GATEWAY_HEARTBEAT_MAX_AGE_SECONDS, 120),
    operationTtlSeconds: num(process.env.GATEWAY_OPERATION_TTL_SECONDS, 600),
    dispatchTimeoutMs: num(process.env.GATEWAY_DISPATCH_TIMEOUT_MS, 60000),
    maxAttempts: num(process.env.GATEWAY_MAX_ATTEMPTS, 5),
    jobEnabled: process.env.GATEWAY_PROVISIONING_JOB_ENABLED !== 'false',
    jobIntervalMs: num(process.env.GATEWAY_PROVISIONING_JOB_INTERVAL_MS, 15000),
  },
};

export function assertSafeConfig() {
  if (env.nodeEnv === 'production') {
    const bad = [];
    if (env.jwt.accessSecret.includes('change-me') || env.jwt.accessSecret.includes('dev-')) bad.push('JWT_ACCESS_SECRET');
    if (env.jwt.refreshSecret.includes('change-me') || env.jwt.refreshSecret.includes('dev-')) bad.push('JWT_REFRESH_SECRET');
    if (!env.db.password || env.db.password === 'change-me') bad.push('DB_PASSWORD');
    if (bad.length) throw new Error(`Unsafe production config: ${bad.join(', ')}`);
  }
}
