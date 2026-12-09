import { z } from 'zod';
import { getPool } from '../../db/pool.js';
import { newId } from '../../utils/ids.js';

// Usage tracking per user/device/day
export const usageSchema = z.object({
  user_id: z.string().uuid(),
  device_id: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  bytes_up: z.number().int().default(0),
  bytes_down: z.number().int().default(0),
  app_id: z.string().uuid().optional(),
});

// Daily usage aggregate
export type DailyUsage = {
  date: string;
  total_bytes_up: number;
  total_bytes_down: number;
  total_bytes: number;
  app_breakdown: Record<string, { bytes_up: number; bytes_down: number }>;
};

// Monthly usage aggregate
export type MonthlyUsage = {
  month: string; // YYYY-MM
  total_bytes_up: number;
  total_bytes_down: number;
  total_bytes: number;
  daily_average_bytes_up: number;
  daily_average_bytes_down: number;
};

// Data budget
export type DataBudget = {
  user_id: string;
  mb_per_day: number;
  reset_day: number; // 1-31
  current_usage_mb: number;
  exceeded: boolean;
  exceeded_at: string | null;
};

// Consumption forecast (simple linear extrapolation)
export type ConsumptionForecast = {
  forecast_days: number;
  projected_bytes_up: number;
  projected_bytes_down: number;
  projected_total: number;
  confidence: 'low' | 'medium' | 'high'; // based on data stability
};

export async function recordUsage(usage: z.infer<typeof usageSchema>): Promise<boolean> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      'INSERT INTO vpn_usage (id, user_id, device_id, date, bytes_up, bytes_down, app_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [newId(), usage.user_id, usage.device_id, usage.date, usage.bytes_up, usage.bytes_down, usage.app_id]
    );
    await conn.commit();
    return true;
  } catch (e) {
    await conn.rollback();
    console.error('Failed to record usage:', e);
    return false;
  } finally {
    conn.release();
  }
}

export async function getDailyUsage(userId: string, targetDate: string): Promise<DailyUsage | null> {
  const pool = getPool();
  const [rows: any[]] = await pool.query(
    `SELECT date, SUM(bytes_up) AS total_bytes_up, SUM(bytes_down) AS total_bytes_down, SUM(bytes_up + bytes_down) AS total_bytes, 
      GROUP_CONCAT(DISTINCT app_id) AS app_ids,
      GROUP_CONCAT(bytes_up) AS app_bytes_up,
      GROUP_CONCAT(bytes_down) AS app_bytes_down
     FROM vpn_usage 
    WHERE user_id = ? AND date = ?
    GROUP BY date`,
    [userId, targetDate]
  );

  if (rows.length === 0) return null;

  const row = rows[0];
  const apps: Record<string, { bytes_up: number; bytes_down: number }> = {};
  const appIds = row.app_ids ? row.app_ids.split(',') : [];
  const appBytesUp = row.app_bytes_up ? row.app_bytes_up.split(',') : [];
  const appBytesDown = row.app_bytes_down ? row.app_bytes_down.split(',') : '';

  for (let i = 0; i < appIds.length; i++) {
    if (appIds[i] && appBytesUp[i] !== undefined) {
      apps[appIds[i]] = {
        bytes_up: parseInt(appBytesUp[i]),
        bytes_down: parseInt(appBytesDown[i] || '0'),
      };
    }
  }

  return {
    date: row.date,
    total_bytes_up: parseInt(row.total_bytes_up || '0'),
    total_bytes_down: parseInt(row.total_bytes_down || '0'),
    total_bytes: parseInt(row.total_bytes || '0'),
    app_breakdown: apps,
  };
}

export async function getMonthlyUsage(userId: string, month: string): Promise<MonthlyUsage | null> {
  const pool = getPool();
  const [rows: any[]] = await pool.query(
    `SELECT DATE(date) AS day, SUM(bytes_up) AS day_bytes_up, SUM(bytes_down) AS day_bytes_down, SUM(bytes_up + bytes_down) AS day_total
     FROM vpn_usage 
    WHERE user_id = ? AND date LIKE ?
    GROUP BY DATE(date)
    ORDER BY day LIMIT 30`,
    [userId, month + '%']
  );

  if (rows.length === 0) return null;

  const totalBytesUp = rows.reduce((sum, row) => sum + (row.day_bytes_up || 0), 0);
  const totalBytesDown = rows.reduce((sum, row) => sum + (row.day_bytes_down || 0), 0);
  const totalBytes = rows.reduce((sum, row) => sum + (row.day_total || 0), 0);
  const daysWithData = rows.length;
  const avgBytesUp = daysWithData > 0 ? totalBytesUp / daysWithData : 0;
  const avgBytesDown = daysWithData > 0 ? totalBytesDown / daysWithData : 0;

  return {
    month,
    total_bytes_up: totalBytesUp,
    total_bytes_down: totalBytesDown,
    total_bytes: totalBytes,
    daily_average_bytes_up: avgBytesUp,
    daily_average_bytes_down: avgBytesDown,
  };
}

export async function setDataBudget(userId: string, mbPerDay: number, resetDay: number = 1): Promise<{ exceeded: boolean; currentUsageMb: number; exceededAt: string | null }> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    
    // Get current month's usage up to reset day
    const today = new Date();
    const resetDate = new Date(today);
    resetDate.setDate(resetDay);
    resetDate.setHours(0, 0, 0, 0);
    
    const [rows: any[]] = await pool.query(
      `SELECT SUM(bytes_up + bytes_down) AS total_bytes FROM vpn_usage 
       WHERE user_id = ? AND date < ?`,
      [userId, resetDate.toISOString().split('T')[0]]
    );
    
    const totalBytes = rows.length > 0 ? rows[0].total_bytes : 0;
    const currentUsageMb = Math.round(totalBytes / (1024 * 1024);
    const exceeded = currentUsageMb > mbPerDay;
    const exceededAt = exceeded ? today.toISOString() : null;
    
    await conn.commit();
    return { exceeded, currentUsageMb, exceededAt };
  } catch (e) {
    await conn.rollback();
    console.error('Failed to set budget:', e);
    return { exceeded: false, currentUsageMb: 0, exceededAt: null };
  } finally {
    conn.release();
  }
}

export async function getConsumptionForecast(userId: string, days: number = 7): Promise<ConsumptionForecast | null> {
  const pool = getPool();
  const [rows: any[]] = await pool.query(
    `SELECT DATE(date) AS day, SUM(bytes_up + bytes_down) AS daily_total FROM vpn_usage WHERE user_id = ? GROUP BY DATE(date) ORDER BY day DESC LIMIT 30`,
    [userId]
  );

  if (rows.length < 3) return null; // need minimum data

  // Simple linear extrapolation: use average of last N days
  const recentDays = rows.slice(0, Math.min(days, rows.length));
  const avgDailyTotal = recentDays.reduce((sum, row) => sum + (row.daily_total || 0), 0) / recentDays.length;
  
  const projectedTotal = Math.round(avgDailyTotal * days);
  const projectedBytesUp = Math.round(avgDailyTotal * 0.5 * days); // rough 50/50 split assumption
  const projectedBytesDown = Math.round(avgDailyTotal * 0.5 * days);
  
  // Confidence based on data consistency (low variance = high confidence)
  const variances = recentDays.map(row => Math.pow((row.daily_total || 0) - avgDailyTotal, 2));
  const meanVariance = variances.reduce((sum, v) => sum + v, 0) / variances.length;
  const stdDev = Math.sqrt(meanVariance);
  const mean = avgDailyTotal;
  const coefficientOfVariation = mean > 0 ? stdDev / mean : 1;
  
  let confidence: 'low' | 'medium' | 'high' = 'low';
  if (coefficientOfVariation < 0.2) confidence = 'high';
  else if (coefficientOfVariation < 0.5) confidence = 'medium';

  return {
    forecast_days: days,
    projected_bytes_up: projectedBytesUp,
    projected_bytes_down: projectedBytesDown,
    projected_total: projectedTotal,
    confidence,
  };
}
