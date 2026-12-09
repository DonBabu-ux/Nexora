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
