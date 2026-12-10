import { z } from 'zod';
import { getPool } from '../config/db.js';

export const networkPreferencesSchema = z.object({
  preferredCountry: z.string().length(2).toUpperCase().optional(),
  autoRotate: z.boolean().default(false),
  rotationIntervalMinutes: z.number().int().min(1).optional(),
  mode: z.enum(['everyday', 'fortress', 'maxPrivacy', 'economy']).default('everyday'),
  dataBudgetMbPerDay: z.number().int().nullable().optional(),
});

export async function getNetworkStatus() {
  return {
    tunnelState: 'DISCONNECTED',
    connected: false,
    currentCountry: null,
    currentExitIp: 'unknown',
    latencyMs: 0,
    bytesSent: 0,
    bytesReceived: 0,
    threatsBlockedToday: 0,
  };
}

/**
 * Available locations derived from real gateway inventory (active servers
 * in active locations). No latency/capacity claims are made — those require
 * live gateway health data (M5). Preferred country, if given, sorts first.
 */
export async function getNetworkRecommendations(_mode, preferredCountry) {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT sl.country_code, sl.country_name, sl.city, COUNT(s.id) AS server_count
     FROM vpn_server_locations sl
     JOIN vpn_servers s ON s.location_id = sl.id AND s.status = 'active'
     WHERE sl.active = TRUE
     GROUP BY sl.country_code, sl.country_name, sl.city
     ORDER BY sl.country_code, sl.city`,
  );
  const recommendations = rows.map((r) => ({
    countryCode: r.country_code,
    countryName: r.country_name,
    city: r.city,
    serverCount: Number(r.server_count),
  }));
  if (preferredCountry) {
    const pref = String(preferredCountry).toUpperCase();
    recommendations.sort((a, b) => (a.countryCode === pref ? -1 : b.countryCode === pref ? 1 : 0));
  }
  return recommendations;
}

export async function getNetworkPreferences(_userId) {
  return { preferredCountry: null, autoRotate: false, rotationIntervalMinutes: null, mode: 'everyday', dataBudgetMbPerDay: null };
}

export async function updateNetworkPreferences(_userId, body) {
  return { ok: true, preferences: body };
}
