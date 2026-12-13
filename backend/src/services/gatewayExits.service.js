import {z} from 'zod';
import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';
import {WG_INTERFACE_RE} from '../validators/gateway.validator.js';
import {normalizeOwnership, isGatewayVisibleTo} from './servers.service.js';

const poolOf = (o) => o || getPool();

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

export const createExitSchema = z.object({
  label: z.string().min(1).max(128),
  ispName: z.string().max(128).optional(),
  countryCode: z.string().length(2).toUpperCase().optional(),
  city: z.string().max(64).optional(),
  publicIp: z.string().ip().optional(),
  egressInterface: z.string().regex(WG_INTERFACE_RE).optional(),
  capacityScore: z.number().int().min(0).max(100).default(100),
}).strict();

function mapExit(r) {
  return {
    id: r.id,
    gatewayId: r.gateway_id,
    label: r.label,
    ispName: r.isp_name || null,
    countryCode: r.country_code || null,
    city: r.city || null,
    publicIp: r.public_ip || null,
    egressInterface: r.egress_interface || null,
    status: r.status,
    capacityScore: r.capacity_score,
    lastReportedAt: r.last_reported_at || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function loadGateway(pool, gatewayId) {
  const [rows] = await pool.query(
    `SELECT s.*, sl.country_code, sl.country_name, sl.city
     FROM vpn_servers s JOIN vpn_server_locations sl ON sl.id = s.location_id
     WHERE s.id = ? LIMIT 1`,
    [gatewayId],
  );
  return rows[0] || null;
}

function assertCanManageExit(gateway, userId, role) {
  if (!gateway) throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway not found');
  if (!isGatewayVisibleTo(gateway, {userId, role})) throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway not found');
  const own = normalizeOwnership(gateway);
  const isOwner = own.ownershipType === 'private' && own.ownerUserId === userId;
  const privileged = role === 'operator' || role === 'admin';
  if (!isOwner && !privileged) throw fail(403, 'FORBIDDEN', 'Only the gateway owner or an operator/admin may manage exits');
}

export async function listGatewayExits(gatewayId, {userId = null, role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const gateway = await loadGateway(pool, gatewayId);
  if (!gateway || !isGatewayVisibleTo(gateway, {userId, role})) {
    throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway not found');
  }
  const [rows] = await pool.query(
    'SELECT * FROM gateway_exits WHERE gateway_id = ? ORDER BY label',
    [gatewayId],
  );
  return rows.map(mapExit);
}

export async function createGatewayExit(userId, gatewayId, body, {role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const gateway = await loadGateway(pool, gatewayId);
  assertCanManageExit(gateway, userId, role);
  const id = newId();
  await pool.query(
    `INSERT INTO gateway_exits (id, gateway_id, label, isp_name, country_code, city, public_ip, egress_interface, status, capacity_score)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    [id, gatewayId, body.label, body.ispName ?? null, body.countryCode ?? null, body.city ?? null,
     body.publicIp ?? null, body.egressInterface ?? null, body.capacityScore ?? 100],
  );
  const [rows] = await pool.query('SELECT * FROM gateway_exits WHERE id = ? LIMIT 1', [id]);
  return mapExit(rows[0]);
}

export async function setGatewayExitStatus(userId, gatewayId, exitId, status, {role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const gateway = await loadGateway(pool, gatewayId);
  assertCanManageExit(gateway, userId, role);
  const [current] = await pool.query('SELECT * FROM gateway_exits WHERE id = ? AND gateway_id = ? LIMIT 1', [exitId, gatewayId]);
  if (!current.length) throw fail(404, 'EXIT_NOT_FOUND', 'Gateway exit not found');
  await pool.query(`UPDATE gateway_exits SET status = ? WHERE id = ?`, [status, exitId]);
  const [rows] = await pool.query('SELECT * FROM gateway_exits WHERE id = ? LIMIT 1', [exitId]);
  return mapExit(rows[0]);
}

/** Signed-agent path: upsert exits reported in heartbeats (schema-validated upstream). */
export async function reportExitsFromAgent(serverId, exits, poolOverride = null) {
  const pool = poolOf(poolOverride);
  if (!Array.isArray(exits) || !exits.length) return [];
  const out = [];
  for (const e of exits) {
    const [existing] = await pool.query(
      'SELECT id FROM gateway_exits WHERE gateway_id = ? AND label = ? LIMIT 1',
      [serverId, e.label],
    );
    if (existing.length) {
      await pool.query(
        `UPDATE gateway_exits SET isp_name = COALESCE(?, isp_name), country_code = COALESCE(?, country_code),
           city = COALESCE(?, city), public_ip = COALESCE(?, public_ip),
           egress_interface = COALESCE(?, egress_interface), capacity_score = COALESCE(?, capacity_score),
           last_reported_at = NOW(), updated_at = NOW() WHERE id = ?`,
        [e.ispName ?? null, e.countryCode ?? null, e.city ?? null, e.publicIp ?? null,
         e.egressInterface ?? null, e.capacityScore ?? null, existing[0].id],
      );
      out.push(existing[0].id);
    } else {
      const id = newId();
      await pool.query(
        `INSERT INTO gateway_exits (id, gateway_id, label, isp_name, country_code, city, public_ip, egress_interface, status, capacity_score, last_reported_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, NOW())`,
        [id, serverId, e.label, e.ispName ?? null, e.countryCode ?? null, e.city ?? null,
         e.publicIp ?? null, e.egressInterface ?? null, e.capacityScore ?? 100],
      );
      out.push(id);
    }
  }
  return out;
}

export async function assertExitSelectable(poolOverride, serverId, exitId) {
  if (!exitId) return null;
  const pool = poolOf(poolOverride);
  const [rows] = await pool.query(
    'SELECT * FROM gateway_exits WHERE id = ? AND gateway_id = ? LIMIT 1',
    [exitId, serverId],
  );
  const row = rows[0];
  if (!row) throw fail(404, 'EXIT_NOT_FOUND', 'Requested exit does not exist on the selected gateway');
  if (row.status !== 'active') throw fail(403, 'EXIT_NOT_AVAILABLE', 'Requested exit is not active');
  return mapExit(row);
}
