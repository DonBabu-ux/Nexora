import {z} from 'zod';
import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';

export const networkPreferencesSchema = z.object({
  preferredCountry: z.string().length(2).toUpperCase().optional(),
  autoRotate: z.boolean().optional(),
  rotationIntervalMinutes: z.number().int().min(1).nullable().optional(),
  mode: z.enum(['everyday', 'fortress', 'maxPrivacy', 'economy']).optional(),
  dataBudgetMbPerDay: z.number().int().min(0).nullable().optional(),
}).strict();

const DEFAULT_PREFS = {
  preferredCountry: null, autoRotate: false, rotationIntervalMinutes: null,
  mode: 'everyday', dataBudgetMbPerDay: null,
};

/**
 * Real status from persisted state: the user's latest connection session and
 * gateway peer assignment. `tunnelState` is PROVISIONED (server-side peer
 * confirmed) rather than CONNECTED — only the device knows its handshake.
 */
export async function getNetworkStatus(userId) {
  const pool = getPool();
  let session = null;
  let assignment = null;
  try {
    const [sRows] = await pool.query(
      `SELECT cs.status, cs.started_at, cs.server_id, sl.country_code, sl.city
       FROM vpn_connection_sessions cs
       LEFT JOIN vpn_servers s ON s.id = cs.server_id
       LEFT JOIN vpn_server_locations sl ON sl.id = s.location_id
       WHERE cs.user_id = ? ORDER BY cs.started_at DESC LIMIT 1`,
      [userId],
    );
    session = sRows[0] || null;
  } catch (e) {
    if (!e || e.code !== 'ER_NO_SUCH_TABLE') throw e;
  }
  try {
    const [aRows] = await pool.query(
      `SELECT status, tunnel_address, server_id FROM gateway_peer_assignments
       WHERE user_id = ? AND status IN ('PENDING','PROVISIONING','ACTIVE','REVOKING','UNKNOWN')
       ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    assignment = aRows[0] || null;
  } catch (e) {
    if (!e || e.code !== 'ER_NO_SUCH_TABLE') throw e;
  }
  const provisioned = !!assignment && assignment.status === 'ACTIVE';
  return {
    tunnelState: provisioned ? 'PROVISIONED' : 'DISCONNECTED',
    provisioned,
    assignmentStatus: assignment?.status || null,
    tunnelAddress: assignment?.tunnel_address || null,
    sessionStatus: session?.status || null,
    sessionStartedAt: session?.started_at || null,
    currentCountry: session?.country_code || null,
    currentCity: session?.city || null,
    serverId: session?.server_id || assignment?.server_id || null,
    connected: false, // device-handshake truth lives on the device only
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

function mapPrefsRow(row) {
  if (!row) return {...DEFAULT_PREFS};
  return {
    preferredCountry: row.preferred_country || null,
    autoRotate: !!row.auto_rotate,
    rotationIntervalMinutes: row.rotation_interval_minutes ?? null,
    mode: row.mode || 'everyday',
    dataBudgetMbPerDay: row.data_budget_mb_per_day ?? null,
  };
}

export async function getNetworkPreferences(userId) {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT preferred_country, auto_rotate, rotation_interval_minutes, mode, data_budget_mb_per_day
     FROM network_preferences
     WHERE user_id = ? AND device_id IS NULL
     ORDER BY created_at DESC LIMIT 1`,
    [userId],
  );
  return mapPrefsRow(rows[0]);
}

/**
 * Persists user-level network preferences (upsert semantics on the latest
 * row for the user). Only provided fields change.
 */
export async function updateNetworkPreferences(userId, body = {}) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT id FROM network_preferences WHERE user_id = ? AND device_id IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
      [userId],
    );
    const current = rows[0] ? await getNetworkPreferences(userId) : {...DEFAULT_PREFS};
    const next = {
      preferredCountry: body.preferredCountry !== undefined ? body.preferredCountry : current.preferredCountry,
      autoRotate: body.autoRotate !== undefined ? body.autoRotate : current.autoRotate,
      rotationIntervalMinutes: body.rotationIntervalMinutes !== undefined ? body.rotationIntervalMinutes : current.rotationIntervalMinutes,
      mode: body.mode !== undefined ? body.mode : current.mode,
      dataBudgetMbPerDay: body.dataBudgetMbPerDay !== undefined ? body.dataBudgetMbPerDay : current.dataBudgetMbPerDay,
    };
    if (rows[0]) {
      await conn.query(
        `UPDATE network_preferences
         SET preferred_country = ?, auto_rotate = ?, rotation_interval_minutes = ?, mode = ?, data_budget_mb_per_day = ?
         WHERE id = ?`,
        [next.preferredCountry, next.autoRotate ? 1 : 0, next.rotationIntervalMinutes, next.mode, next.dataBudgetMbPerDay, rows[0].id],
      );
    } else {
      await conn.query(
        `INSERT INTO network_preferences (id, user_id, device_id, preferred_country, auto_rotate, rotation_interval_minutes, mode, data_budget_mb_per_day)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
        [newId(), userId, next.preferredCountry, next.autoRotate ? 1 : 0, next.rotationIntervalMinutes, next.mode, next.dataBudgetMbPerDay],
      );
    }
    await conn.commit();
    return {ok: true, preferences: next};
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}
