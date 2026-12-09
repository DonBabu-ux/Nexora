import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, closePool } from '../config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, '../../migrations_pg');
const legacyDir = path.resolve(__dirname, '../../migrations');

async function run() {
  const pool = getPool();
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  const dir = fs.existsSync(migrationsDir) ? migrationsDir : legacyDir;
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    : [];

  for (const file of files) {
    const [rows] = await pool.query('SELECT 1 FROM schema_migrations WHERE name = ?', [file]);
    if (rows.length) {
      console.log(`[migrate] skip ${file}`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    console.log(`[migrate] apply ${file}`);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Allow multiple statements separated by ; (simple splitter; keep migrations straightforward)
      const statements = sql
        .split(/;\s*\n/)
        .map((s) => s.trim())
        .filter((s) => s.length && !s.startsWith('--'));
      for (const stmt of statements) {
        try { await conn.query(stmt); }
        catch (e) {
          // tolerate "already exists" for idempotent reruns on PG
          const msg = String(e.message || '');
          if (e.code === '42P07' || e.code === '42701' || e.code === '42710' || e.code === '42P16' || msg.includes('already exists')) {
            console.log('[migrate] notice:', msg.split('\n')[0]);
          } else { throw e; }
        }
      }
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }
  console.log('[migrate] done');
}

run().catch((err) => {
  console.error('[migrate] failed', err.message);
  process.exitCode = 1;
}).finally(async () => {
  await closePool().catch(() => {});
});
