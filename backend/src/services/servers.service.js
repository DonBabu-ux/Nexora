import { z } from 'zod';
import { getPool } from '../config/db.js';
import { newId } from '../utils/ids.js';

const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;

export const serverLocationSchema = z.object({
  country_code: z.string().length(2).toUpperCase(),
  country_name: z.string().max(64),
  city: z.string().max(64),
  region_label: z.string().max(64),
  active: z.boolean().default(true),
});

export const serverSchema = z.object({
  location_id: z.string().min(1),
  name: z.string().max(128),
  hostname: z.string().max(255),
  public_ip: z.string().ip(),
  wg_public_key: z.string().regex(WG_KEY_RE, 'WireGuard public key base64').optional(),
  wg_port: z.number().int().min(1).max(65535).default(51820),
  status: z.enum(['active', 'draining', 'offline', 'maintenance']).default('offline'),
  capacity_score: z.number().int().min(0).max(100).default(100),
});

export async function listServerLocations() {
  const pool = getPool();
  const [rows] = await pool.query(
    'SELECT id, country_code, country_name, city, region_label, active, created_at FROM vpn_server_locations ORDER BY country_code, city'
  );
  return rows.map((r) => ({
    id: r.id,
    country_code: r.country_code,
    country_name: r.country_name,
    city: r.city,
    region_label: r.region_label,
    active: !!r.active,
    createdAt: r.created_at,
  }));
}

export async function getRecommendedServer(mode, region, opts = {}) {
  const pool = getPool();
  const modePolicy = {
    everyday: { minCapacity: 70 },
    fortress: { minCapacity: 90 },
    maxPrivacy: { minCapacity: 80 },
    economy: { minCapacity: 50 },
  };
  const policy = modePolicy[mode] || modePolicy.everyday;
  const params = [policy.minCapacity];
  let where = `WHERE sl.active = TRUE AND s.status = 'active' AND s.capacity_score >= ?`;
  if (region) { params.push(region); where += ` AND sl.country_code = ?`; }
  if (opts.agentEligible) {
    // Agent mode: only gateways that can actually confirm provisioning are
    // selectable — fresh agent heartbeat, WireGuard key configured, and an
    // active agent credential. (Requires migration 0008 columns.)
    const maxAgeSeconds = Number(opts.heartbeatMaxAgeSeconds) || 120;
    params.push(maxAgeSeconds);
    where += ` AND s.wg_public_key IS NOT NULL
      AND s.last_agent_seen_at IS NOT NULL
      AND s.last_agent_seen_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)
      AND EXISTS (
        SELECT 1 FROM gateway_agent_credentials c
        WHERE c.server_id = s.id AND c.status = 'active' AND c.revoked_at IS NULL
      )`;
  }
  // s.* so pre-0008 databases (without agent columns) still return a row;
  // agent fields then default in the mapping below.
  const q = `
    SELECT s.*, sl.country_name, sl.city
    FROM vpn_servers s
    JOIN vpn_server_locations sl ON s.location_id = sl.id
    ${where}
    ORDER BY s.capacity_score DESC, RAND() LIMIT 1`;
  const [rows] = await pool.query(q, params);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id, name: `${row.country_code}-${row.city}`, hostname: row.hostname,
    publicIp: row.public_ip, wgPort: row.wg_port, status: row.status, capacityScore: row.capacity_score,
    wgPublicKey: row.wg_public_key || null, countryCode: row.country_code, city: row.city,
    wgInterface: row.wg_interface || 'wg0',
    addressPoolCidr: row.address_pool_cidr || '10.66.0.0/24',
    agentVersion: row.agent_version || null,
    agentStatus: row.agent_status || 'unknown',
    lastAgentSeenAt: row.last_agent_seen_at || null,
  };
}

export async function updateServerHealth(serverId, health) {
  const pool = getPool();
  await pool.query(
    `INSERT INTO vpn_server_health (server_id, status, cpu_pct, mem_pct, active_sessions, latency_ms, packet_loss_pct, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [serverId, health.status, health.cpu, health.mem, health.sessions, health.latency, health.loss]
  );
  await pool.query('UPDATE vpn_servers SET status = ?, updated_at = NOW() WHERE id = ?', [health.status || 'active', serverId]);
  return true;
}

export async function assignGateway(entryServerId, exitServerId, deviceId) {
  const pool = getPool();
  const assignmentId = newId();
  await pool.query(
    `INSERT INTO gateway_assignments (id, entry_server_id, exit_server_id, device_id, assigned_at)
     VALUES (?, ?, ?, ?, NOW())`,
    [assignmentId, entryServerId, exitServerId, deviceId]
  );
  return { id: assignmentId, entryServerId, exitServerId, deviceId, assignedAt: new Date().toISOString() };
}

export async function releaseGateway(assignmentId) {
  const pool = getPool();
  const [result] = await pool.query(
    'UPDATE gateway_assignments SET ended_at = NOW() WHERE id = ? AND ended_at IS NULL',
    [assignmentId]
  );
  return (result.affectedRows || 0) > 0;
}
