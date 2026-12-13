import crypto from 'crypto';
import {z} from 'zod';
import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';
import {sha256Hex} from '../utils/crypto.js';
import {newGatewaySecret} from '../utils/gatewaySigning.js';
import {parseCidr, WG_KEY_RE, WG_INTERFACE_RE} from '../validators/gateway.validator.js';
import {queueRevokeForAssignment} from './gatewayProvisioning.service.js';
import {normalizeOwnership, gatewayLabel} from './servers.service.js';

const poolOf = (o) => o || getPool();
const ENROLL_TTL_SECONDS = 30 * 60;

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

export const createPrivateGatewaySchema = z.object({
  displayName: z.string().min(1).max(128),
  locationId: z.string().min(1).max(64),
  hostname: z.string().min(1).max(255),
  publicIp: z.string().ip(),
  wgPublicKey: z.string().regex(WG_KEY_RE, 'wgPublicKey must be a WireGuard public key (base64, 44 chars)'),
  wgPort: z.number().int().min(1).max(65535).default(51820),
  wgInterface: z.string().regex(WG_INTERFACE_RE).default('wg0'),
  addressPoolCidr: z.string().min(9).max(64).default('10.66.0.0/24'),
}).strict();

export const updatePrivateGatewaySchema = z.object({
  displayName: z.string().min(1).max(128).optional(),
  locationId: z.string().min(1).max(64).optional(),
  hostname: z.string().min(1).max(255).optional(),
  publicIp: z.string().ip().optional(),
  wgPublicKey: z.string().regex(WG_KEY_RE).optional(),
  wgPort: z.number().int().min(1).max(65535).optional(),
  wgInterface: z.string().regex(WG_INTERFACE_RE).optional(),
  addressPoolCidr: z.string().min(9).max(64).optional(),
}).strict();

export const enrolSchema = z.object({
  gatewayId: z.string().min(1).max(64),
  enrollmentSecret: z.string().min(32).max(512),
  agentPublicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'agentPublicKey must be a 32-byte Ed25519 public key (base64)'),
  signature: z.string().regex(/^[A-Za-z0-9+/=_-]+$/, 'signature must be base64/base64url'),
  nonce: z.string().min(16).max(256),
  reportedWgPublicKey: z.string().regex(WG_KEY_RE),
  agentVersion: z.string().min(1).max(64),
  wgInterface: z.string().regex(WG_INTERFACE_RE),
  addressPoolCidr: z.string().max(64).optional(),
}).strict();

export function enrolmentMessage({gatewayId, agentPublicKey, nonce}) {
  return Buffer.from(`kenya-konnect.gateway.enroll.v1:${gatewayId}:${agentPublicKey}:${nonce}`, 'utf8');
}

export function verifyEnrolmentSignature({agentPublicKeyB64, message, signatureB64}) {
  const pub = Buffer.from(agentPublicKeyB64, 'base64');
  if (pub.length !== 32) return false;
  const sigRaw = String(signatureB64).replace(/-/g, '+').replace(/_/g, '/');
  const pad = sigRaw.length % 4 === 2 ? '==' : sigRaw.length % 4 === 3 ? '=' : '';
  const sig = Buffer.from(sigRaw + pad, 'base64');
  try {
    const key = crypto.createPublicKey({key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub]), format: 'der', type: 'spki'});
    return crypto.verify(null, message, key, sig);
  } catch {
    return false;
  }
}

function mapGateway(row) {
  const own = normalizeOwnership(row);
  return {
    id: row.id,
    locationId: row.location_id,
    countryCode: row.country_code || null,
    countryName: row.country_name || null,
    city: row.city || null,
    hostname: row.hostname,
    publicIp: row.public_ip,
    wgPort: row.wg_port || 51820,
    wgPublicKey: row.wg_public_key || null,
    status: row.status,
    capacityScore: row.capacity_score,
    wgInterface: row.wg_interface || 'wg0',
    addressPoolCidr: row.address_pool_cidr || '10.66.0.0/24',
    agentVersion: row.agent_version || null,
    agentStatus: row.agent_status || 'unknown',
    lastAgentSeenAt: row.last_agent_seen_at || null,
    ...own,
    label: gatewayLabel(row),
  };
}

async function loadGatewayRow(pool, gatewayId) {
  const [rows] = await pool.query(
    `SELECT s.*, sl.country_code, sl.country_name, sl.city
     FROM vpn_servers s JOIN vpn_server_locations sl ON sl.id = s.location_id
     WHERE s.id = ? LIMIT 1`,
    [gatewayId],
  );
  return rows[0] || null;
}

function assertManageable(row, userId, role, {allowPrivilegedSuspend = false} = {}) {
  if (!row) throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway not found');
  const own = normalizeOwnership(row);
  const isOwner = own.ownershipType === 'private' && own.ownerUserId === userId;
  const isPrivileged = role === 'operator' || role === 'admin';
  if (!isOwner && !(allowPrivilegedSuspend && isPrivileged)) {
    // Existence hiding for other users' private gateways.
    throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway not found');
  }
  return own;
}

async function mintEnrollment(conn, gatewayId, userId) {
  const secret = crypto.randomBytes(32).toString('base64url');
  const id = newId();
  await conn.query(
    `INSERT INTO gateway_enrollments (id, gateway_id, owner_user_id, token_hash, status, expires_at)
     VALUES (?, ?, ?, ?, 'pending', DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [id, gatewayId, userId, sha256Hex(secret), ENROLL_TTL_SECONDS],
  );
  return {enrollmentId: id, secret, expiresInSeconds: ENROLL_TTL_SECONDS};
}

export async function createPrivateGateway(userId, body, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const parsed = parseCidr(body.addressPoolCidr || '10.66.0.0/24');
  if (!parsed || parsed.prefix < 16 || parsed.prefix > 30) {
    throw fail(400, 'INVALID_ADDRESS_POOL', 'addressPoolCidr must be an IPv4 CIDR with prefix /16../30');
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [loc] = await conn.query('SELECT id FROM vpn_server_locations WHERE id = ? LIMIT 1', [body.locationId]);
    if (!loc.length) throw fail(404, 'LOCATION_NOT_FOUND', 'Location not found');
    const gatewayId = newId();
    await conn.query(
      `INSERT INTO vpn_servers
         (id, location_id, name, hostname, public_ip, wg_public_key, wg_port, status, capacity_score,
          wg_interface, address_pool_cidr, ownership_type, owner_user_id, visibility, display_name, registration_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'offline', 50, ?, ?, 'private', ?, 'owner_only', ?, 'pending_verification')`,
      [gatewayId, body.locationId, body.displayName, body.hostname, body.publicIp, body.wgPublicKey,
       body.wgPort || 51820, body.wgInterface || 'wg0', body.addressPoolCidr || '10.66.0.0/24', userId, body.displayName],
    );
    const enrollment = await mintEnrollment(conn, gatewayId, userId);
    await conn.commit();
    const row = await loadGatewayRow(pool, gatewayId);
    return {
      gateway: mapGateway(row),
      enrollmentSecret: enrollment.secret,
      enrollmentExpiresInSeconds: enrollment.expiresInSeconds,
      secretNote: 'Store this enrolment secret in the gateway agent environment (ENROLLMENT_SECRET) now; it expires soon, is single-use, and will not be shown again.',
    };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function listPrivateGateways(userId, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const [rows] = await pool.query(
    `SELECT s.*, sl.country_code, sl.country_name, sl.city
     FROM vpn_servers s JOIN vpn_server_locations sl ON sl.id = s.location_id
     WHERE s.ownership_type = 'private' AND s.owner_user_id = ?
     ORDER BY s.created_at DESC`,
    [userId],
  );
  return rows.map(mapGateway);
}

export async function getPrivateGateway(userId, gatewayId, {role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const row = await loadGatewayRow(pool, gatewayId);
  const own = normalizeOwnership(row || {});
  const privileged = role === 'operator' || role === 'admin';
  if (!row || own.ownershipType !== 'private' || !(own.ownerUserId === userId || privileged)) {
    throw fail(404, 'GATEWAY_NOT_FOUND', 'Gateway not found');
  }
  return mapGateway(row);
}

export async function updatePrivateGateway(userId, gatewayId, body, {role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM vpn_servers WHERE id = ? LIMIT 1 FOR UPDATE', [gatewayId]);
    const row = rows[0];
    assertManageable(row, userId, role);
    if (normalizeOwnership(row).registrationStatus === 'revoked') {
      throw fail(409, 'GATEWAY_REVOKED', 'Revoked gateways cannot be modified; create a new gateway');
    }
    const securityChanged =
      (body.wgPublicKey && body.wgPublicKey !== row.wg_public_key) ||
      (body.addressPoolCidr && body.addressPoolCidr !== row.address_pool_cidr) ||
      (body.wgInterface && body.wgInterface !== row.wg_interface);
    if (body.addressPoolCidr) {
      const parsed = parseCidr(body.addressPoolCidr);
      if (!parsed || parsed.prefix < 16 || parsed.prefix > 30) {
        throw fail(400, 'INVALID_ADDRESS_POOL', 'addressPoolCidr must be an IPv4 CIDR with prefix /16../30');
      }
    }
    await conn.query(
      `UPDATE vpn_servers SET
         display_name = COALESCE(?, display_name),
         location_id = COALESCE(?, location_id),
         hostname = COALESCE(?, hostname),
         public_ip = COALESCE(?, public_ip),
         wg_public_key = COALESCE(?, wg_public_key),
         wg_port = COALESCE(?, wg_port),
         wg_interface = COALESCE(?, wg_interface),
         address_pool_cidr = COALESCE(?, address_pool_cidr),
         ${securityChanged ? `registration_status = 'pending_verification', verified_at = NULL,` : ''}
         updated_at = NOW()
       WHERE id = ?`,
      [body.displayName ?? null, body.locationId ?? null, body.hostname ?? null, body.publicIp ?? null,
       body.wgPublicKey ?? null, body.wgPort ?? null, body.wgInterface ?? null, body.addressPoolCidr ?? null, gatewayId],
    );
    if (securityChanged) {
      await conn.query(
        `UPDATE gateway_agent_credentials SET status = 'revoked', revoked_at = NOW()
         WHERE server_id = ? AND status = 'active'`,
        [gatewayId],
      );
      await conn.query(
        `UPDATE gateway_enrollments SET status = 'revoked'
         WHERE gateway_id = ? AND status = 'pending'`,
        [gatewayId],
      );
    }
    await conn.commit();
    return getPrivateGateway(userId, gatewayId, {role}, pool);
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function rotateEnrollment(userId, gatewayId, {role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM vpn_servers WHERE id = ? LIMIT 1 FOR UPDATE', [gatewayId]);
    assertManageable(rows[0], userId, role);
    await conn.query(
      `UPDATE gateway_enrollments SET status = 'revoked' WHERE gateway_id = ? AND status = 'pending'`,
      [gatewayId],
    );
    const enrollment = await mintEnrollment(conn, gatewayId, userId);
    await conn.commit();
    return {
      enrollmentSecret: enrollment.secret,
      enrollmentExpiresInSeconds: enrollment.expiresInSeconds,
      secretNote: 'Store this enrolment secret in the gateway agent environment (ENROLLMENT_SECRET) now; it expires soon, is single-use, and will not be shown again.',
    };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function suspendPrivateGateway(userId, gatewayId, {role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM vpn_servers WHERE id = ? LIMIT 1 FOR UPDATE', [gatewayId]);
    assertManageable(rows[0], userId, role, {allowPrivilegedSuspend: true});
    await conn.query(
      `UPDATE vpn_servers SET registration_status = 'suspended', suspended_at = NOW(), updated_at = NOW() WHERE id = ?`,
      [gatewayId],
    );
    await conn.commit();
    return getPrivateGateway(userId, gatewayId, {role}, pool);
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function revokePrivateGateway(userId, gatewayId, {role = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM vpn_servers WHERE id = ? LIMIT 1 FOR UPDATE', [gatewayId]);
    const row = rows[0];
    const own = assertManageable(row, userId, role, {allowPrivilegedSuspend: role === 'admin'});
    if (own.registrationStatus === 'revoked') {
      await conn.commit();
      return {gatewayId, status: 'revoked', alreadyRevoked: true};
    }
    await conn.query(
      `UPDATE vpn_servers SET registration_status = 'revoked', revoked_at = NOW(), status = 'offline', updated_at = NOW() WHERE id = ?`,
      [gatewayId],
    );
    await conn.query(
      `UPDATE gateway_agent_credentials SET status = 'revoked', revoked_at = NOW() WHERE server_id = ? AND status = 'active'`,
      [gatewayId],
    );
    await conn.query(
      `UPDATE gateway_enrollments SET status = 'revoked' WHERE gateway_id = ? AND status = 'pending'`,
      [gatewayId],
    );
    const [assignments] = await conn.query(
      `SELECT * FROM gateway_peer_assignments
       WHERE server_id = ? AND status IN ('PENDING','PROVISIONING','ACTIVE','UNKNOWN','REVOKING') FOR UPDATE`,
      [gatewayId],
    );
    let queued = 0;
    for (const a of assignments) {
      await conn.query(
        `UPDATE gateway_operations SET status = 'FAILED', last_error = 'gateway revoked'
         WHERE assignment_id = ? AND type = 'PROVISION_PEER' AND status = 'PENDING'`,
        [a.id],
      );
      if (a.status !== 'REVOKING') {
        await conn.query(`UPDATE gateway_peer_assignments SET status = 'REVOKING' WHERE id = ?`, [a.id]);
      }
      if (await queueRevokeForAssignment(conn, {...a, status: 'REVOKING'})) queued += 1;
    }
    await conn.query(
      `UPDATE gateway_assignments SET ended_at = NOW() WHERE (entry_server_id = ? OR exit_server_id = ?) AND ended_at IS NULL`,
      [gatewayId, gatewayId],
    ).catch(() => {});
    await conn.commit();
    return {gatewayId, status: 'revoked', peerRevocationsQueued: queued};
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function rotatePrivateGatewayCredential(userId, gatewayId, {label = null} = {}, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const row = await loadGatewayRow(pool, gatewayId);
  assertManageable(row, userId, null);
  if (normalizeOwnership(row).registrationStatus === 'revoked') {
    throw fail(409, 'GATEWAY_REVOKED', 'Revoked gateways cannot receive new credentials');
  }
  const secret = newGatewaySecret();
  const credentialId = newId();
  await pool.query(
    `INSERT INTO gateway_agent_credentials (id, server_id, label, secret_hash, status)
     VALUES (?, ?, ?, ?, 'active')`,
    [credentialId, gatewayId, label || 'owner-rotation', sha256Hex(secret)],
  );
  return {
    credential: {id: credentialId, serverId: gatewayId, label: label || 'owner-rotation', status: 'active'},
    secret,
    secretNote: 'Store this secret in the gateway agent environment (GATEWAY_SECRET) now; it will not be shown again. Revoke the old credential after the agent confirms.',
  };
}

export async function revokePrivateGatewayCredential(userId, gatewayId, credentialId, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const row = await loadGatewayRow(pool, gatewayId);
  assertManageable(row, userId, null);
  const [result] = await pool.query(
    `UPDATE gateway_agent_credentials SET status = 'revoked', revoked_at = NOW()
     WHERE id = ? AND server_id = ? AND status = 'active'`,
    [credentialId, gatewayId],
  );
  if (!result.affectedRows) throw fail(404, 'CREDENTIAL_NOT_FOUND', 'Active credential not found for this gateway');
  return {id: credentialId, serverId: gatewayId, status: 'revoked'};
}

/**
 * One-time enrolment exchange. Runs over TLS in production; the raw
 * enrolment secret and the issued agent secret are never stored or logged.
 */
export async function consumeEnrollment(body, poolOverride = null) {
  const pool = poolOf(poolOverride);
  const tokenHash = sha256Hex(String(body.enrollmentSecret || ''));
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [eRows] = await conn.query(
      'SELECT * FROM gateway_enrollments WHERE token_hash = ? LIMIT 1 FOR UPDATE',
      [tokenHash],
    );
    const enrollment = eRows[0];
    const generic = () => fail(401, 'ENROLLMENT_FAILED', 'Enrolment failed');
    if (!enrollment || enrollment.gateway_id !== body.gatewayId) throw generic();
    if (enrollment.status !== 'pending') throw generic();
    if (new Date(enrollment.expires_at).getTime() <= Date.now()) {
      await conn.query(`UPDATE gateway_enrollments SET status = 'expired' WHERE id = ?`, [enrollment.id]);
      await conn.commit();
      throw generic();
    }
    const message = enrolmentMessage({gatewayId: body.gatewayId, agentPublicKey: body.agentPublicKey, nonce: body.nonce});
    if (!verifyEnrolmentSignature({agentPublicKeyB64: body.agentPublicKey, message, signatureB64: body.signature})) {
      throw generic();
    }
    const [gRows] = await conn.query('SELECT * FROM vpn_servers WHERE id = ? LIMIT 1 FOR UPDATE', [body.gatewayId]);
    const gateway = gRows[0];
    if (!gateway || normalizeOwnership(gateway).ownershipType !== 'private') throw generic();
    if (normalizeOwnership(gateway).registrationStatus === 'revoked') throw generic();
    if (body.reportedWgPublicKey !== gateway.wg_public_key) throw generic();
    if (gateway.wg_interface && body.wgInterface !== gateway.wg_interface) throw generic();

    await conn.query(
      `UPDATE gateway_enrollments SET status = 'consumed', consumed_at = NOW(), agent_public_key = ?
       WHERE id = ?`,
      [body.agentPublicKey, enrollment.id],
    );
    const secret = newGatewaySecret();
    const credentialId = newId();
    await conn.query(
      `INSERT INTO gateway_agent_credentials (id, server_id, label, secret_hash, status)
       VALUES (?, ?, ?, ?, 'active')`,
      [credentialId, body.gatewayId, 'enrolment-issued', sha256Hex(secret)],
    );
    await conn.query(
      `UPDATE vpn_servers SET agent_version = ?, agent_status = 'online', last_agent_seen_at = NOW(),
         address_pool_cidr = COALESCE(?, address_pool_cidr), updated_at = NOW()
       WHERE id = ?`,
      [body.agentVersion, body.addressPoolCidr ?? null, body.gatewayId],
    );
    await conn.commit();
    return {
      gatewayId: body.gatewayId,
      credentialId,
      secret,
      contractVersion: '1',
      secretNote: 'Store this credential as GATEWAY_SECRET in the agent environment now; it will not be shown again.',
    };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}
