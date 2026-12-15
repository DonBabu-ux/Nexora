import mysql from 'mysql2/promise';
import { env } from './env.js';

let pool;

export function getPool() {
  if (!pool) {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    pool = mysql.createPool({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: env.db.database,
      waitForConnections: true,
      // Serverless functions fan out; keep pool small to avoid exhausting MySQL.
      connectionLimit: isServerless ? 2 : 10,
      namedPlaceholders: false,
      timezone: 'Z',
      multipleStatements: false,
      connectTimeout: 10000,
    });
  }
  return pool;
}

export async function dbHealth() {
  try {
    const p = getPool();
    await p.query('SELECT 1 AS ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
