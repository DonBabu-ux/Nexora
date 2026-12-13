import { z } from 'zod';
import { getPool } from '../config/db.js';
import { env } from '../config/env.js';
import { newId } from '../utils/ids.js';
import { parseCidr } from '../validators/gateway.validator.js';
import { rankCandidates } from './routingScore.service.js';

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

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

/** Ownership fields with pre-0010 defaults (managed/verified) for old DBs. */
export function normalizeOwnership(row = {}) {
  return {
    ownershipType: row.ownership_type || row.ownershipType || 'managed',
    ownerUserId: row.owner_user_id || row.ownerUserId || null,
    visibility: row.visibility || 'public',
    displayName: row.display_name || row.displayName || null,
    registrationStatus: row.registration_status || row.registrationStatus || 'verified',
    verifiedAt: row.verified_at || row.verifiedAt || null,
    suspendedAt: row.suspended_at || row.suspendedAt || null,
    revokedAt: row.revoked_at || row.revokedAt || null,
    role: row.role || 'both',
  };
}

export function gatewayLabel(row) {
  const own = normalizeOwnership(row);
  const loc = row.country_name || row.countryName
    ? `${row.country_name || row.countryName} — ${row.city || ''}`.trim()
    : `${row.country_code || row.countryCode || ''}-${row.city || ''}`;
  if (own.ownershipType === 'private') {
    return `${own.displayName || 'My Private Gateway'} — ${loc} (owner-supplied location)`;
  }
  return `Kenya Konnect — ${loc}`;
}

function isPrivilegedRole(role) {
  return role === 'operator' || role === 'admin';
}

/** Visibility: managed = public; private = owner only (operators/admins may oversee). */
export function isGatewayVisibleTo(row, {userId = null, role = null} = {}) {
  const own = normalizeOwnership(row);
  if (own.ownershipType === 'managed') return true;
  if (isPrivilegedRole(role)) return true;
  return Boolean(userId && own.ownerUserId === userId);
}

/**
 * Single selection predicate shared by list/recommended/connect/assign.
 * `row` may be a DB row or a mapped server object.
 */
export function isGatewaySelectable(row, {
  userId = null,
  role = null,
  ownership = 'auto',
  heartbeatMaxAgeSeconds = env.gateway.heartbeatMaxAgeSeconds,
  now = Date.now(),
  requireFreshHeartbeat = true,
} = {}) {
  if (!row) return false;
  const own = normalizeOwnership(row);
  const status = row.status;
  const wgKey = row.wg_public_key || row.wgPublicKey || null;
  if (status !== 'active') return false;
  if (!wgKey) return false;
  if (own.registrationStatus !== 'verified') return false;
  if (own.suspendedAt || own.revokedAt) return false;
  if (!isGatewayVisibleTo(row, {userId, role})) return false;
  if (ownership === 'managed' && own.ownershipType !== 'managed') return false;
  if (ownership === 'private' && own.ownershipType !== 'private') return false;
  if (requireFreshHeartbeat) {
    const seenRaw = row.last_agent_seen_at || row.lastAgentSeenAt;
    if (!seenRaw) return false;
    const seen = new Date(seenRaw).getTime();
    if (!Number.isFinite(seen)) return false;
    const ageSec = (now - seen) / 1000;
    if (ageSec < 0 || ageSec > heartbeatMaxAgeSeconds) return false;
  }
  return true;
}

function mapServerRow(row) {
  const own = normalizeOwnership(row);
  const parsedPool = parseCidr(row.address_pool_cidr || '10.66.0.0/24');
  return {
    id: row.id,
    name: `${row.country_code}-${row.city}`,
    hostname: row.hostname,
    publicIp: row.public_ip,
    publicIpColumn: row.public_ip,
    wgPort: row.wg_port || 51820,
    status: row.status,
    capacityScore: row.capacity_score,
    wgPublicKey: row.wg_public_key || null,
    countryCode: row.country_code,
    countryName: row.country_name || null,
    city: row.city,
    wgInterface: row.wg_interface || 'wg0',
    addressPoolCidr: row.address_pool_cidr || '10.66.0.0/24',
    addressPoolPrefix: parsedPool ? parsedPool.prefix : null,
    agentVersion: row.agent_version || null,
    agentStatus: row.agent_status || 'unknown',
    lastAgentSeenAt: row.last_agent_seen_at || null,
    locationId: row.location_id || null,
    ...own,
    label: gatewayLabel(row),
  };
}

async function loadMeasurements(pool, serverIds) {
  const out = {};
  if (!serverIds.length) return out;
  for (const id of serverIds) out[id] = {};
  try {
    const [hRows] = await pool.query(
      `SELECT * FROM vpn_server_health WHERE server_id IN (${serverIds.map(() => '?').join(',')}) ORDER BY recorded_at DESC`,
      serverIds,
    );
    for (const r of hRows) {
      const m = out[r.server_id];
      if (m && !m.healthStatus) {
        m.healthStatus = r.status;
        m.latencyMs = r.latency_ms === null || r.latency_ms === undefined ? null : Number(r.latency_ms);
        m.packetLossPct = r.packet_loss_pct === null || r.packet_loss_pct === undefined ? null : Number(r.packet_loss_pct);
        m.healthRecordedAt = r.recorded_at;
      }
    }
  } catch { /* health table shape varies across migrations; treat as unmeasured */ }
  try {
    const [oRows] = await pool.query(
      `SELECT server_id, COUNT(*) AS n FROM gateway_peer_assignments
       WHERE server_id IN (${serverIds.map(() => '?').join(',')})
         AND status IN ('PENDING','PROVISIONING','ACTIVE','UNKNOWN','REVOKING')
       GROUP BY server_id`,
      serverIds,
    );
    for (const r of oRows) if (out[r.server_id]) out[r.server_id].activePeers = Number(r.n);
  } catch { /* pre-0008 DBs: occupancy unmeasured */ }
  return out;
}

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

const MODE_POLICY = {
  everyday: {minCapacity: 70},
  fortress: {minCapacity: 90},
  maxPrivacy: {minCapacity: 80},
  economy: {minCapacity: 50},
};

/**
 * Recommended gateway for a user/mode.
 * opts: {agentEligible, heartbeatMaxAgeSeconds, userId, role, ownership
 *        ('auto'|'managed'|'private'), gatewayId (explicit), intelligent}
 */
export async function getRecommendedServer(mode, region, opts = {}) {
  const pool = opts.poolOverride || getPool();
  const policy = MODE_POLICY[mode] || MODE_POLICY.everyday;
  const params = [policy.minCapacity];
  let where = `WHERE sl.active = TRUE AND s.status = 'active' AND s.capacity_score >= ?`;
  if (opts.gatewayId) { params.push(opts.gatewayId); where += ` AND s.id = ?`; }
  else if (region) { params.push(region); where += ` AND sl.country_code = ?`; }
  if (opts.agentEligible) {
    const maxAgeSeconds = Number(opts.heartbeatMaxAgeSeconds) || env.gateway.heartbeatMaxAgeSeconds || 120;
    params.push(maxAgeSeconds);
    where += ` AND s.wg_public_key IS NOT NULL
      AND s.last_agent_seen_at IS NOT NULL
      AND s.last_agent_seen_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)
      AND EXISTS (
        SELECT 1 FROM gateway_agent_credentials c
        WHERE c.server_id = s.id AND c.status = 'active' AND c.revoked_at IS NULL
      )`;
  }
  const q = `
    SELECT s.*, sl.country_code, sl.country_name, sl.city
    FROM vpn_servers s
    JOIN vpn_server_locations sl ON s.location_id = sl.id
    ${where}
    ORDER BY s.capacity_score DESC LIMIT 50`;
  const [rows] = await pool.query(q, params);
  if (!rows.length) return null;

  const now = opts.now || Date.now();
  const visible = rows.filter((r) => isGatewaySelectable(r, {
    userId: opts.userId || null,
    role: opts.role || null,
    ownership: opts.ownership || 'auto',
    heartbeatMaxAgeSeconds: Number(opts.heartbeatMaxAgeSeconds) || env.gateway.heartbeatMaxAgeSeconds || 120,
    now,
    requireFreshHeartbeat: Boolean(opts.agentEligible),
  }));
  if (!visible.length) return null;

  const mapped = visible.map(mapServerRow);
  if (opts.intelligent === false) {
    const first = mapped[0];
    return {...first, routingScore: null, scoreBreakdown: null};
  }
  const measurements = await loadMeasurements(pool, mapped.map((m) => m.id));
  const ranked = rankCandidates(mapped, measurements, {now});
  return ranked[0] || null;
}

export async function updateServerHealth(serverId, health = {}) {
  const pool = getPool();
  const serverStatus = health.status || 'active';
  const healthStatus = serverStatus === 'active' ? 'healthy' : serverStatus === 'draining' ? 'degraded' : 'down';
  await pool.query(
    `INSERT INTO vpn_server_health (server_id, status, cpu_pct, mem_pct, active_sessions, latency_ms, packet_loss_pct, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [serverId, healthStatus, health.cpu ?? null, health.mem ?? null, health.sessions ?? null, health.latency ?? null, health.loss ?? null]
  );
  await pool.query('UPDATE vpn_servers SET status = ?, updated_at = NOW() WHERE id = ?', [serverStatus, serverId]);
  return true;
}

export async function listGateways(userId = null, role = null, poolOverride = null) {
  const pool = poolOverride || getPool();
  const [rows] = await pool.query(
    `SELECT s.*, sl.country_name FROM vpn_servers s
     JOIN vpn_server_locations sl ON sl.id = s.location_id
     WHERE s.status = 'active' AND sl.active = TRUE
     ORDER BY sl.country_code, s.name`,
  );
  const now = Date.now();
  const visible = rows.filter((r) => isGatewayVisibleTo(r, {userId, role}));
  const measurements = await loadMeasurements(pool, visible.map((r) => r.id));
  return visible.map((row) => {
    const seen = row.last_agent_seen_at ? new Date(row.last_agent_seen_at).getTime() : NaN;
    const own = normalizeOwnership(row);
    const m = measurements[row.id] || {};
    return {
      id: row.id,
      name: `${row.country_code}-${row.city}`,
      label: gatewayLabel(row),
      countryCode: row.country_code,
      countryName: row.country_name,
      city: row.city,
      status: row.status,
      capacityScore: row.capacity_score,
      wgPort: row.wg_port || 51820,
      agentOnline: Number.isFinite(seen) && now - seen <= env.gateway.heartbeatMaxAgeSeconds * 1000,
      hasWireGuardKey: !!row.wg_public_key,
      ownership: own.ownershipType,
      ownershipType: own.ownershipType,
      ownerUserId: own.ownershipType === 'private' && (isPrivilegedRole(role) || own.ownerUserId === userId) ? own.ownerUserId : null,
      displayName: own.displayName,
      registrationStatus: own.registrationStatus,
      selectable: isGatewaySelectable(row, {userId, role, now}),
      latestHealth: m.healthStatus ? {
        status: m.healthStatus,
        latencyMs: m.latencyMs ?? null,
        packetLossPct: m.packetLossPct ?? null,
        recordedAt: m.healthRecordedAt || null,
      } : null,
      activePeers: m.activePeers ?? 0,
    };
  });
}

async function loadServerWithLocation(pool, serverId) {
  const [rows] = await pool.query(
    `SELECT s.*, sl.country_code, sl.country_name, sl.city
     FROM vpn_servers s JOIN vpn_server_locations sl ON sl.id = s.location_id
     WHERE s.id = ? LIMIT 1`,
    [serverId],
  );
  return rows[0] || null;
}

export async function assignGateway(entryServerId, exitServerId, deviceId, userId, opts = {}) {
  const pool = opts.poolOverride || getPool();
  const role = opts.role || null;
  if (userId) {
    const [dRows] = await pool.query(
      "SELECT status FROM vpn_devices WHERE id = ? AND user_id = ? LIMIT 1",
      [deviceId, userId],
    );
    if (!dRows[0] || dRows[0].status !== 'active') {
      throw fail(403, 'DEVICE_NOT_ACTIVE', 'Device not found or not active for this user');
    }
  }
  for (const [label, serverId] of [['entry', entryServerId], ['exit', exitServerId]]) {
    const row = await loadServerWithLocation(pool, serverId);
    if (!row) throw fail(404, 'GATEWAY_NOT_FOUND', `${label} gateway not found`);
    if (!isGatewayVisibleTo(row, {userId, role})) {
      throw fail(403, 'GATEWAY_NOT_VISIBLE', `${label} gateway is not available to this user`);
    }
    const own = normalizeOwnership(row);
    if (own.registrationStatus === 'suspended' || own.registrationStatus === 'revoked') {
      throw fail(403, 'GATEWAY_NOT_AVAILABLE', `${label} gateway is not currently available`);
    }
    if (row.status !== 'active') throw fail(403, 'GATEWAY_NOT_AVAILABLE', `${label} gateway is not active`);
    if (!row.wg_public_key) throw fail(403, 'GATEWAY_NOT_CONFIGURED', `${label} gateway is missing WireGuard configuration`);
  }
  const assignmentId = newId();
  await pool.query(
    `INSERT INTO gateway_assignments (id, entry_server_id, exit_server_id, device_id, assigned_at)
     VALUES (?, ?, ?, ?, NOW())`,
    [assignmentId, entryServerId, exitServerId, deviceId]
  );
  return {id: assignmentId, entryServerId, exitServerId, deviceId, assignedAt: new Date().toISOString()};
}

export async function releaseGateway(assignmentId, userId) {
  const pool = getPool();
  if (userId) {
    const [rows] = await pool.query(
      `SELECT ga.id FROM gateway_assignments ga
       JOIN vpn_devices d ON d.id = ga.device_id
       WHERE ga.id = ? AND d.user_id = ? AND ga.ended_at IS NULL LIMIT 1`,
      [assignmentId, userId],
    );
    if (!rows[0]) {
      const err = new Error('Gateway assignment not found for this user');
      err.status = 404; err.code = 'NOT_FOUND'; throw err;
    }
  }
  const [result] = await pool.query(
    'UPDATE gateway_assignments SET ended_at = NOW() WHERE id = ? AND ended_at IS NULL',
    [assignmentId]
  );
  return (result.affectedRows || 0) > 0;
}
