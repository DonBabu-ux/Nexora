import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;
let pool;

function convertPlaceholders(sql) {
  // Convert MySQL-style ? placeholders to pg $1..n (ignore ?? which we don't use)
  let i = 0;
  let out = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let idx = 0; idx < sql.length; idx++) {
    const ch = sql[idx];
    const next = sql[idx + 1];
    if (inLineComment) {
      out += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      out += ch;
      if (ch === '*' && next === '/') { out += '/'; idx++; inBlockComment = false; }
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') { inLineComment = true; out += ch; continue; }
      if (ch === '/' && next === '*') { inBlockComment = true; out += ch; continue; }
    }
    if (ch === "'" && !inDouble) {
      out += ch;
      if (inSingle && next === "'") { out += "'"; idx++; continue; } // escaped ''
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) { inDouble = !inDouble; out += ch; continue; }
    if (ch === '?' && !inSingle && !inDouble) {
      i += 1;
      out += `$${i}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function normalizeSql(sql) {
  let s = convertPlaceholders(sql);
  // MySQLisms used in codebase
  s = s.replace(/\bNOW\(\)\s*-\s*INTERVAL\s+(\d+)\s+HOUR\b/gi, "NOW() - INTERVAL '$1 hours'");
  s = s.replace(/\bINSERT\s+IGNORE\s+INTO\b/gi, 'INSERT INTO');
  // MySQL INSERT ... ON DUPLICATE KEY UPDATE name = VALUES(name) etc.
  // Simple case: we convert common pattern used in our migrations/code.
  s = s.replace(/ON DUPLICATE KEY UPDATE\s+([\s\S]*?)$/i, (m, body) => {
    const b = body.replace(/VALUES\((\w+)\)/g, 'EXCLUDED.$1');
    // Need a conflict target; caller should use ON CONFLICT in PG-native SQL.
    // For our limited use, fall back to DO NOTHING when we can't infer.
    return `ON CONFLICT DO UPDATE SET ${b}`;
  });
  return s;
}

function makeResult(result) {
  // mysql2 returns [rows, fields] for SELECT and [ResultSetHeader] for writes.
  if (result.command === 'SELECT') {
    const rows = result.rows;
    return [rows, result.fields];
  }
  const header = {
    affectedRows: result.rowCount ?? 0,
    rowCount: result.rowCount ?? 0,
    insertId: null,
  };
  // also return rows for INSERT..RETURNING compatibility
  const rows = result.rows || [];
  // mimic mysql2: for writes, return [header, undefined] but some code expects rows on SELECT only.
  // We attach affectedRows on rows too just in case.
  rows.affectedRows = header.affectedRows;
  return [rows.length ? rows : header, result.fields];
}

class PgConnection {
  constructor(client, pool) { this.client = client; this.pool = pool; this.released = false; }
  async query(sql, params = []) {
    const res = await this.client.query(normalizeSql(sql), params);
    if (res.command === 'SELECT') return [res.rows, res.fields];
    const header = { affectedRows: res.rowCount ?? 0, rowCount: res.rowCount ?? 0, insertId: null };
    const rows = res.rows || [];
    rows.affectedRows = header.affectedRows;
    // For SELECT-like RETURNING, callers may destructure [rows]
    if (rows.length > 0) return [rows, res.fields];
    return [header, res.fields];
  }
  async beginTransaction() { await this.client.query('BEGIN'); }
  async commit() { await this.client.query('COMMIT'); }
  async rollback() { await this.client.query('ROLLBACK'); }
  release() { if (!this.released) { this.released = true; this.client.release(); } }
}

class CompatPool {
  constructor(pgPool) { this.pgPool = pgPool; }
  async query(sql, params = []) {
    const res = await this.pgPool.query(normalizeSql(sql), params);
    if (res.command === 'SELECT') return [res.rows, res.fields];
    const header = { affectedRows: res.rowCount ?? 0, rowCount: res.rowCount ?? 0, insertId: null };
    const rows = res.rows || [];
    rows.affectedRows = header.affectedRows;
    if (rows.length > 0) return [rows, res.fields];
    return [header, res.fields];
  }
  async getConnection() {
    const client = await this.pgPool.connect();
    return new PgConnection(client, this.pgPool);
  }
  async end() { await this.pgPool.end(); }
}

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL || env.db.url || '';
    const pgPool = connectionString
      ? new Pool({ connectionString, ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false } })
      : new Pool({
          host: env.db.host,
          port: env.db.port,
          user: env.db.user,
          password: env.db.password,
          database: env.db.database,
          max: 10,
          ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
        });
    pool = new CompatPool(pgPool);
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
  if (pool) { await pool.end(); pool = undefined; }
}
