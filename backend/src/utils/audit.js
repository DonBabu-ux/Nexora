import { getPool } from '../config/db.js';
import { newId } from './ids.js';

export async function auditLog({ actorUserId = null, actorRole = null, action, targetType = null, targetId = null, details = null, ip = null }) {
  try {
    const pool = getPool();
    await pool.query(
      `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, details_json, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [newId(), actorUserId, actorRole, action, targetType, targetId, details ? JSON.stringify(details) : null, ip]
    );
  } catch (err) {
    // Audit logging must never break the main flow, but must be visible in logs.
    console.error('[audit] failed to write audit log', { action, err: err.message });
  }
}
