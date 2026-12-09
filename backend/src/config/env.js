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
    url: process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '',
    host: process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.DB_PORT, 5432),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'postgres',
    ssl: process.env.DB_SSL === 'true',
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
};

export function assertSafeConfig() {
  if (env.nodeEnv === 'production') {
    const bad = [];
    if (env.jwt.accessSecret.includes('change-me') || env.jwt.accessSecret.includes('dev-')) bad.push('JWT_ACCESS_SECRET');
    if (env.jwt.refreshSecret.includes('change-me') || env.jwt.refreshSecret.includes('dev-')) bad.push('JWT_REFRESH_SECRET');
    if (!env.db.url && (!env.db.password || env.db.password === 'change-me')) bad.push('DB_PASSWORD_or_DATABASE_URL');
    if (bad.length) throw new Error(`Unsafe production config: ${bad.join(', ')}`);
  }
}
