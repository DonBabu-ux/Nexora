import { getPool } from '../config/db.js';

const LEVEL = { user: 0, support: 1, operator: 2, admin: 3 };

export async function loadUserRole(userId) {
  if (!userId) return 'user';
  const pool = getPool();
  const [rows] = await pool.query('SELECT role, status FROM vpn_users WHERE id = ? LIMIT 1', [userId]);
  const user = rows[0];
  if (!user || user.status !== 'active') return null;
  return user.role || 'user';
}

export function requireRole(minRole) {
  const min = LEVEL[minRole] ?? 99;
  return async function roleGuard(req, res, next) {
    try {
      if (!req.auth?.userId) {
        return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      }
      const pool = getPool();
      const [rows] = await pool.query('SELECT role, status FROM vpn_users WHERE id = ? LIMIT 1', [req.auth.userId]);
      const user = rows[0];
      if (!user || user.status !== 'active') {
        return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'User not active' } });
      }
      const role = user.role || 'user';
      if ((LEVEL[role] ?? 0) < min) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient role' } });
      }
      req.auth.role = role;
      next();
    } catch (err) {
      next(err);
    }
  };
}
