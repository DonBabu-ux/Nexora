import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, closePool } from '../config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, '../../migrations');

async function run() {
  const pool = getPool();
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  const files = fs.existsSync(migrationsDir)
    ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
    : [];

  for (const file of files) {
    const [rows] = await pool.query('SELECT 1 FROM schema_migrations WHERE name = ?', [file]);
    if (rows.length) {
      console.log(`[migrate] skip ${file}`);
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    console.log(`[migrate] apply ${file}`);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Allow multiple statements separated by ; (simple splitter; keep migrations straightforward).
      // Strip whole-line -- comments from each chunk instead of dropping the
      // chunk: dropping it silently skipped the first statement of any
      // migration file that starts with a comment header.
      const statements = sql
        .split(/;\s*\n/)
        .map((s) => s.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').trim())
        .filter((s) => s.length);
      for (const stmt of statements) {
        try { await conn.query(stmt); }
        catch (e) {
          const msg = String(e.message || '');
          if (e.code === 'ER_TABLE_EXISTS_ERROR' || e.code === 'ER_DUP_FIELDNAME' || e.code === 'ER_DUP_KEYNAME' || msg.includes('already exists') || msg.includes('Duplicate')) {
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
