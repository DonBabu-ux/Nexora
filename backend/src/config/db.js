import mysql from 'mysql2/promise';
import { env } from './env.js';

let pool;

export function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: env.db.database,
      waitForConnections: true,
      connectionLimit: 10,
      namedPlaceholders: false,
      timezone: 'Z',
      multipleStatements: false,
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
    return { ok: false, error: err.code || err.message };
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
