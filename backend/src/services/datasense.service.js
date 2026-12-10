import { z } from 'zod';

export const usageSchema = z.object({
  user_id: z.string().min(1).optional(),
  device_id: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  bytes_up: z.number().int().default(0),
  bytes_down: z.number().int().default(0),
  app_id: z.string().optional(),
});

export async function recordUsage(_usage) { return { ok: true }; }
export async function getDailyUsage(_userId, date) { return { date, total_bytes_up: 0, total_bytes_down: 0, total_bytes: 0, app_breakdown: {} }; }
export async function getMonthlyUsage(_userId, month) { return { month, total_bytes_up: 0, total_bytes_down: 0, total_bytes: 0, daily_average_bytes_up: 0, daily_average_bytes_down: 0 }; }
export async function getDataBudget(_userId) { return { mb_per_day: null, reset_day: 1, current_usage_mb: 0, exceeded: false }; }
export async function setDataBudget(_userId, mbPerDay) { return { ok: true, mb_per_day: mbPerDay }; }

/**
 * Projection derived solely from recorded monthly usage (no invented
 * measurements). While usage recording is not yet wired to real counters,
 * this returns zeros with the basis stated explicitly.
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
