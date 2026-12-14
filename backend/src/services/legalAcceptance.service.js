import { z } from 'zod';
import { getPool } from '../config/db.js';
import { newId } from '../utils/ids.js';

export const acceptanceSchema = z.object({
  documentKey: z.enum(['terms', 'privacy', 'acceptable_use', 'security_notice']),
  documentVersion: z.string().min(1).max(32),
  action: z.enum(['accepted', 'acknowledged']).default('accepted'),
  appVersion: z.string().max(32).optional(),
  locale: z.string().max(16).optional(),
});

export async function recordAcceptance({ userId, body, source = 'mobile_app' }) {
  const pool = getPool();
  const id = newId();
  await pool.query(
    `INSERT INTO legal_document_acceptances
      (id, user_id, document_key, document_version, action, app_version, locale, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, body.documentKey, body.documentVersion, body.action, body.appVersion || null, body.locale || null, source]
  );
  return { id, userId, documentKey: body.documentKey, documentVersion: body.documentVersion, action: body.action };
}

export async function listAcceptances(userId) {
  const pool = getPool();
  try {
    const [rows] = await pool.query(
      `SELECT id, document_key, document_version, action, accepted_at, app_version, locale
       FROM legal_document_acceptances WHERE user_id = ? ORDER BY accepted_at DESC LIMIT 100`,
      [userId]
    );
    return rows;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') return [];
    throw e;
  }
}
