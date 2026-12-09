import { z } from 'zod';
import { getPool } from '../../db/pool.js';
import { newId } from '../../utils/ids.js';

const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;

// Gateway location record
export const serverLocationSchema = z.object({
  country_code: z.string().length(2).uppercase(),
  country_name: z.string().max(64),
  city: z.string().max(64),
  region_label: z.string().max(64),
  active: z.boolean().default(true),
});

// VPN server record
export const serverSchema = z.object({
  location_id: z.string().uuid(),
  name: z.string().max(128),
  hostname: z.string().max(255),
  public_ip: z.string().ip(),
  wg_public_key: z.string().regex(WG_KEY_RE, 'WireGuard public key base64').optional(),
  wg_port: z.number().int().min(1).max(65535).default(51820),
  status: z.enum('active', 'draining', 'offline', 'maintenance').default('offline'),
  capacity_score: z.number().int().min(0).max(100).default(100),
]);

// Capacity metrics (time-series lite)
export const capacityMetricsSchema = z.object({
  server_id: z.string().uuid(),
  cpu_pct: z.number().min(0).max(100),
  mem_pct: z.number().min(0).max(100),
  active_sessions: z.number().int().min(0),
  bandwidth_gb: z.number().default(0).optional(),
  latency_ms: z.number().int().default(0).optional(),
  packet_loss_pct: z.number().min(0).max(100).default(0).optional(),
  recorded_at: z.string().datetime(),
});

// Server health snapshot
export type ServerHealth = {
  id: string;
  status: 'healthy' | 'degraded' | 'down';
  cpu_pct?: number;
  mem_pct?: number;
  active_sessions?: number;
  latency_ms?: number;
  packet_loss_pct?: number;
  last_heartbeat: string;
};

// List server locations (admin/API)
export async function listServerLocations(): Promise<any[]> {
  const pool = getPool();
  const [rows] = await pool.query(
    'SELECT id, country_code, country_name, city, region_label, active, created_at FROM vpn_server_locations ORDER BY country_code, city'
  );
  return rows.map((r: any) => ({
    id: r.id,
    country_code: r.country_code,
    country_name: r.country_name,
    city: r.city,
    region_label: r.region_label,
    active: r.active,
    createdAt: r.created_at,
  }));
}

// Get recommended server based on mode and optional region
export async function getRecommendedServer(mode: string, region?: string): Promise<any | null> {
  const pool = getPool();
  const modePolicy: any = {
    everyday: { minCapacity: 70, preferStable: true },
    fortress: { minCapacity: 90, preferStable: false },
    maxPrivacy: { minCapacity: 80, preferStable: false, multiHop: true },
    economy: { minCapacity: 50, preferStable: true, lowBandwidth: true },
  };

  const policy = modePolicy[mode] || modePolicy.everyday;

  // Build query: active servers in region (or any if no region), with capacity >= min
  let query = 'SELECT s.id, s.location_id, sl.country_code, sl.country_name, sl.city, s.hostname, s.public_ip, s.wg_port, s.status, s.capacity_score ';
  query += 'FROM vpn_servers s ';
  query += 'JOIN vpn_server_locations sl ON s.location_id = sl.id ';
  query += 'WHERE sl.active = TRUE AND s.status = \'active\' ';

  if (region) {
    query += `AND sl.country_code = '${region}' `;
  }

  query += `AND s.capacity_score >= ${policy.minCapacity} `;
  query += 'ORDER BY s.capacity_score DESC, s.latency_ms ASC NULLS FIRST, RANDOM() LIMIT 1';

  const [rows: any[]] = await pool.query(query);

  if (rows.length === 0) {
    // Fall back to any active server
    const fallbackQuery = 'SELECT s.id, s.location_id, sl.country_code, sl.country_name, sl.city, s.hostname, s.public_ip, s.wg_port, s.status, s.capacity_score FROM vpn_servers s JOIN vpn_server_locations sl ON s.location_id = sl.id WHERE sl.active = TRUE AND s.status = \'active\' ORDER BY s.capacity_score DESC, RANDOM() LIMIT 1';
    const [fallbackRows: any[]] = await pool.query(fallbackQuery);
    return fallbackRows.length ? { id: fallbackRows[0].id, name: `${fallbackRows[0].country_code}-${fallbackRows[0].city}`, hostname: fallbackRows[0].hostname, publicIp: fallbackRows[0].public_ip, wgPort: fallbackRows[0].wg_port, status: fallbackRows[0].status, capacityScore: fallbackRows[0].capacity_score } : null;
  }

  const row = rows[0];
  return { id: row.id, name: `${row.country_code}-${row.city}`, hostname: row.hostname, publicIp: row.public_ip, wgPort: row.wg_port, status: row.status, capacityScore: row.capacity_score };
}

// Update server health from gateway-agent
export async function updateServerHealth(serverId: string, health: { status: string; cpu?: number; mem?: number; sessions?: number; latency?: number; loss?: number }): Promise<boolean> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO vpn_server_health (server_id, status, cpu_pct, mem_pct, active_sessions, latency_ms, packet_loss_pct, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [serverId, health.status, health.cpu, health.mem, health.sessions, health.latency, health.loss]
    );
    await conn.query(
      'UPDATE vpn_servers SET status = ?, capacity_score = capacity_score + 1, updated_at = NOW() WHERE id = ?',
      [health.status, serverId]
    );
    await conn.commit();
    return true;
  } catch (e) {
    await conn.rollback();
    console.error('Failed to update server health:', e);
    return false;
  } finally {
    conn.release();
  }
}

// Gateway assignment (entry/exit tracking for multi-hop)
export type GatewayAssignment = {
  id: string;
  entryServerId: string;
  exitServerId: string;
  deviceId: string;
  assignedAt: string;
  endedAt?: string;
};

export async function assignGateway(entryServerId: string, exitServerId: string, deviceId: string): Promise<GatewayAssignment> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const assignmentId = newId();
    await conn.query(
      `INSERT INTO gateway_assignments (id, entry_server_id, exit_server_id, device_id, assigned_at)
       VALUES (?, ?, ?, ?, NOW())`,
      [assignmentId, entryServerId, exitServerId, deviceId]
    );
    await conn.commit();
    return {
      id: assignmentId,
      entryServerId,
      exitServerId,
      deviceId,
      assignedAt: new Date().toISOString(),
    };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function releaseGateway(assignmentId: string): Promise<boolean> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      'UPDATE gateway_assignments SET ended_at = NOW() WHERE id = AND ended_at IS NULL',
      [assignmentId]
    );
    await conn.commit();
    return result.affectedRows > 0;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
