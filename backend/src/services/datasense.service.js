import {z} from 'zod';
import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';
import {getNetworkPreferences, updateNetworkPreferences} from './network.service.js';

export const usageSchema = z.object({
  device_id: z.string().min(1).max(64).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  bytes_up: z.number().int().min(0).default(0),
  bytes_down: z.number().int().min(0).default(0),
  app_id: z.string().min(1).max(26).optional(),
}).strict();

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Records a usage sample reported by the user's own client. The user is
 * always the authenticated caller (never a client-supplied user_id), and a
 * device_id, when given, must belong to that user.
 */
export async function recordUsage({userId, device_id, date, bytes_up = 0, bytes_down = 0, app_id}) {
  const pool = getPool();
  if (device_id) {
    const [rows] = await pool.query('SELECT status FROM vpn_devices WHERE id = ? AND user_id = ? LIMIT 1', [device_id, userId]);
    if (!rows[0]) throw fail(404, 'DEVICE_NOT_FOUND', 'Device not found for this user');
  }
  if (app_id) {
    const [rows] = await pool.query('SELECT id FROM vpn_apps WHERE id = ? LIMIT 1', [app_id]);
    if (!rows[0]) throw fail(400, 'UNKNOWN_APP', 'app_id does not reference a registered app');
  }
  const id = newId();
  await pool.query(
    `INSERT INTO vpn_usage (id, user_id, device_id, date, bytes_up, bytes_down, app_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, device_id || null, date || todayIso(), Math.trunc(bytes_up), Math.trunc(bytes_down), app_id || null],
  );
  return {ok: true, id};
}

export async function getDailyUsage(userId, date) {
  const pool = getPool();
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayIso();
  const [[agg]] = await pool.query(
    `SELECT COALESCE(SUM(bytes_up),0) AS up, COALESCE(SUM(bytes_down),0) AS down, COUNT(*) AS samples
     FROM vpn_usage WHERE user_id = ? AND date = ?`,
    [userId, day],
  );
  const [appRows] = await pool.query(
    `SELECT app_id, COALESCE(SUM(bytes_up),0) AS up, COALESCE(SUM(bytes_down),0) AS down
     FROM vpn_usage WHERE user_id = ? AND date = ? GROUP BY app_id`,
    [userId, day],
  );
  const appBreakdown = {};
  for (const r of appRows) {
    appBreakdown[r.app_id || 'unattributed'] = {
      bytes_up: Number(r.up), bytes_down: Number(r.down), total: Number(r.up) + Number(r.down),
    };
  }
  const up = Number(agg?.up || 0);
  const down = Number(agg?.down || 0);
  return {
    date: day, total_bytes_up: up, total_bytes_down: down, total_bytes: up + down,
    samples: Number(agg?.samples || 0), app_breakdown: appBreakdown,
  };
}

export async function getMonthlyUsage(userId, month) {
  const pool = getPool();
  const m = month && /^\d{4}-\d{2}$/.test(month) ? month : todayIso().slice(0, 7);
  const [[agg]] = await pool.query(
    `SELECT COALESCE(SUM(bytes_up),0) AS up, COALESCE(SUM(bytes_down),0) AS down, COUNT(*) AS samples
     FROM vpn_usage WHERE user_id = ? AND DATE_FORMAT(date, '%Y-%m') = ?`,
    [userId, m],
  );
  const [y, mo] = m.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const up = Number(agg?.up || 0);
  const down = Number(agg?.down || 0);
  return {
    month: m, total_bytes_up: up, total_bytes_down: down, total_bytes: up + down,
    daily_average_bytes_up: Math.round(up / daysInMonth),
    daily_average_bytes_down: Math.round(down / daysInMonth),
    samples: Number(agg?.samples || 0),
  };
}

export async function getDataBudget(userId) {
  const prefs = await getNetworkPreferences(userId);
  const today = await getDailyUsage(userId, todayIso());
  const currentUsageMb = today.total_bytes / (1024 * 1024);
  const exceeded = prefs.dataBudgetMbPerDay != null && currentUsageMb > prefs.dataBudgetMbPerDay;
  return {
    mb_per_day: prefs.dataBudgetMbPerDay, reset_day: 1,
    current_usage_mb: Math.round(currentUsageMb * 100) / 100,
    exceeded,
  };
}

export async function setDataBudget(userId, mbPerDay) {
  if (mbPerDay != null && (!Number.isFinite(mbPerDay) || mbPerDay < 0)) {
    throw fail(400, 'INVALID_BUDGET', 'mbPerDay must be a non-negative number or null');
  }
  await updateNetworkPreferences(userId, {dataBudgetMbPerDay: mbPerDay == null ? null : Math.trunc(mbPerDay)});
  const budget = await getDataBudget(userId);
  return {
    ok: true,
    mb_per_day: budget.mb_per_day,
    currentUsageMb: budget.current_usage_mb,
    exceeded: budget.exceeded,
    exceededAt: budget.exceeded ? new Date().toISOString() : null,
  };
}

/**
 * Projection derived solely from recorded monthly usage (no invented
 * measurements). With no recordings it honestly returns zeros.
 */
export async function getConsumptionForecast(userId, days = 7) {
  const horizon = Math.min(90, Math.max(1, Math.trunc(days) || 7));
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthly = await getMonthlyUsage(userId, month);
  const totalBytes = Number(monthly.total_bytes || 0);
  const dailyAverageBytes = totalBytes / 30;
  return {
    days: horizon,
    basis: 'recorded_usage_current_month',
    dailyAverageBytes: Math.round(dailyAverageBytes),
    projectedBytes: Math.round(dailyAverageBytes * horizon),
  };
}
