import { z } from 'zod';
import crypto from 'crypto';
import { getPool } from '../config/db.js';
import { newId } from '../utils/ids.js';
import { queueRevocationsForDevice } from './gatewayProvisioning.service.js';
import { sha256Hex } from '../utils/crypto.js';

const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;

export const registerDeviceSchema = z.object({
  deviceLabel: z.string().min(1).max(128).optional(),
  platform: z.enum(['android', 'ios', 'linux', 'windows', 'macos']).default('android'),
  publicKey: z.string().regex(WG_KEY_RE, 'publicKey must be a WireGuard public key (base64, 44 chars)'),
  keyVersion: z.number().int().min(1).max(100).default(1),
  // Proof-of-possession: client signs the nonce with the PRIVATE key (Ed25519) corresponding to this public key.
  // The signature proves the client holds the private key without sending it.
  // For WireGuard keys, we use the same Curve25519 key material via X25519 public key encoding as a
  // public identifier AND require an Ed25519-style detached signature over a server-issued nonce
  // using the device's signing keypair. To keep M2 practical without native WG key misuse, the client
  // generates a dedicated Ed25519 signing keypair for PoP and sends its public key as `popPublicKey`;
  // the WireGuard keypair remains separate and local. Server stores only public material.
  popPublicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'popPublicKey must be base64 (32-byte Ed25519 public key)'),
  nonce: z.string().min(16).max(256),
  signature: z.string().regex(/^[A-Za-z0-9+/=_-]+$/, 'signature must be base64/base64url'),
});

export const registerNonceSchema = z.object({
  deviceFingerprintHash: z.string().max(128).optional(),
});

export function createNonce() {
  return crypto.randomBytes(32).toString('base64url');
}

const NONCE_TTL_MS = 5 * 60 * 1000;
const NONCE_TTL_SECONDS = NONCE_TTL_MS / 1000;

// Nonce store: DB-backed (registration_nonces, migration 0009) so issuance
// and consumption are atomic and shared across control-plane instances.
// The raw nonce is never stored — only its SHA-256 hash. If the DB is
// unreachable (or the table is not migrated yet), fall back to the in-memory
// map (single-instance only) rather than failing registration outright.
const memoryNonces = new Map(); // key: `${userId}:${nonce}` -> expiresAt

function memoryIssue(userId, nonce) {
  memoryNonces.set(`${userId}:${nonce}`, Date.now() + NONCE_TTL_MS);
  for (const [k, exp] of memoryNonces) if (exp < Date.now()) memoryNonces.delete(k);
}

function memoryConsume(userId, nonce) {
  const k = `${userId}:${nonce}`;
  const exp = memoryNonces.get(k);
  if (!exp) return false;
  memoryNonces.delete(k);
  return exp >= Date.now();
}

export async function issueNonce(userId, poolOverride) {
  const nonce = createNonce();
  try {
    const pool = poolOverride || getPool();
    await pool.query(
      `INSERT INTO registration_nonces (id, user_id, nonce_hash, expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
      [newId(), userId, sha256Hex(nonce), NONCE_TTL_SECONDS],
    );
    return {nonce, expiresInSeconds: NONCE_TTL_SECONDS, store: 'db'};
  } catch (e) {
    console.warn(`[devices] DB nonce store unavailable (${e.code || e.message}); falling back to in-memory nonces`);
    memoryIssue(userId, nonce);
    return {nonce, expiresInSeconds: NONCE_TTL_SECONDS, store: 'memory'};
  }
}

export async function consumeNonce(userId, nonce, poolOverride) {
  try {
    const pool = poolOverride || getPool();
    const [result] = await pool.query(
      'DELETE FROM registration_nonces WHERE user_id = ? AND nonce_hash = ? AND expires_at > NOW()',
      [userId, sha256Hex(nonce)],
    );
    if (result.affectedRows > 0) return true;
    // Not in DB (expired, unknown, or issued via memory fallback): check memory.
    return memoryConsume(userId, nonce);
  } catch {
    return memoryConsume(userId, nonce);
  }
}

export function verifyPopSignature({ popPublicKeyB64, nonce, signatureB64, userId }) {
  // Signature is over a stable context string to prevent cross-context replay.
  const message = Buffer.from(`nexora.device.register.v1:${userId}:${nonce}`, 'utf8');
  const pub = Buffer.from(popPublicKeyB64, 'base64');
  if (pub.length !== 32) return false;
  // Accept base64 or base64url
  const sigRaw = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = sigRaw.length % 4 === 2 ? '==' : sigRaw.length % 4 === 3 ? '=' : '';
  const sig = Buffer.from(sigRaw + pad, 'base64');
  try {
    const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub]), format: 'der', type: 'spki' });
    return crypto.verify(null, message, key, sig);
  } catch {
    return false;
  }
}

export async function registerDevice({ userId, body }) {
  if (!(await consumeNonce(userId, body.nonce))) {
    const err = new Error('Invalid or expired registration nonce'); err.status = 400; err.code = 'INVALID_NONCE'; throw err;
  }
  const ok = verifyPopSignature({ popPublicKeyB64: body.popPublicKey, nonce: body.nonce, signatureB64: body.signature, userId });
  if (!ok) {
    const err = new Error('Invalid proof-of-possession signature'); err.status = 400; err.code = 'INVALID_POP_SIGNATURE'; throw err;
  }

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Enforce per-user/device binding and prevent duplicate active public key registration.
    // A WireGuard public key is a device identity: it must not be actively
    // registered to two accounts at once (gateway peer collision).
    const [dup] = await conn.query(
      `SELECT d.id, d.user_id FROM vpn_devices d JOIN device_public_keys k ON k.device_id = d.id
       WHERE k.public_key = ? AND k.active = 1 AND d.status = 'active' LIMIT 1`,
      [body.publicKey]
    );
    if (dup.length) {
      const sameUser = dup[0].user_id === userId;
      const err = new Error(sameUser
        ? 'Device/public key already registered'
        : 'WireGuard public key already registered to another account');
      err.status = 409; err.code = sameUser ? 'DEVICE_ALREADY_REGISTERED' : 'DEVICE_KEY_IN_USE'; throw err;
    }

    // Tombstone: a WireGuard public key whose device was revoked must not
    // be re-registered (that would resurrect a revoked device identity
    // after a fresh login). Recovery is a fresh local identity (new
    // keypair) via Profile > Reset local device identity.
    const [revokedKey] = await conn.query(
      `SELECT 1 AS ok FROM device_public_keys k
       JOIN vpn_devices d ON d.id = k.device_id
       WHERE k.public_key = ? AND d.status = 'revoked' LIMIT 1`,
      [body.publicKey],
    );
    if (revokedKey.length) {
      const err = new Error('This WireGuard key belonged to a revoked device and cannot be re-registered. Reset the local device identity to generate a new keypair.');
      err.status = 409; err.code = 'DEVICE_KEY_REVOKED'; throw err;
    }

    const deviceId = newId();
    const keyId = newId();
    await conn.query(
      'INSERT INTO vpn_devices (id, user_id, device_label, platform, status) VALUES (?, ?, ?, ?, \'active\')',
      [deviceId, userId, body.deviceLabel || null, body.platform || 'android']
    );
    // Store the PoP public key for audit/future challenges (migration 0007).
    // Fall back to the pre-0007 shape if the column is not migrated yet, so a
    // partially deployed DB does not break registration.
    try {
      await conn.query(
        'INSERT INTO device_public_keys (id, device_id, public_key, pop_public_key, key_version, active) VALUES (?, ?, ?, ?, ?, 1)',
        [keyId, deviceId, body.publicKey, body.popPublicKey, body.keyVersion || 1]
      );
    } catch (e) {
      if (e && e.code === 'ER_BAD_FIELD_ERROR') {
        await conn.query(
          'INSERT INTO device_public_keys (id, device_id, public_key, key_version, active) VALUES (?, ?, ?, ?, 1)',
          [keyId, deviceId, body.publicKey, body.keyVersion || 1]
        );
      } else { throw e; }
    }
    await conn.commit();
    return {
      device: { id: deviceId, userId, deviceLabel: body.deviceLabel || null, platform: body.platform || 'android', status: 'active' },
      publicKey: { id: keyId, keyVersion: body.keyVersion || 1, active: true },
    };
  } catch (e) {
    await conn.rollback();
    if (e && e.code === 'ER_DUP_ENTRY') {
      const err = new Error('Device/public key already registered'); err.status = 409; err.code = 'DEVICE_ALREADY_REGISTERED'; throw err;
    }
    throw e;
  } finally {
    conn.release();
  }
}

export async function listDevices({ userId }) {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT d.id, d.device_label, d.platform, d.status, d.last_seen_at, d.created_at,
            k.public_key, k.key_version, k.active as key_active
     FROM vpn_devices d
     LEFT JOIN device_public_keys k ON k.device_id = d.id AND k.active = 1
     WHERE d.user_id = ? ORDER BY d.created_at DESC`,
    [userId]
  );
  return rows.map((r) => ({
    id: r.id,
    deviceLabel: r.device_label,
    platform: r.platform,
    status: r.status,
    lastSeenAt: r.last_seen_at,
    createdAt: r.created_at,
    activePublicKey: r.public_key ? { publicKey: r.public_key, keyVersion: r.key_version, active: !!r.key_active } : null,
  }));
}

export async function revokeDevice({ userId, deviceId }) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT id, user_id, status FROM vpn_devices WHERE id = ? LIMIT 1 FOR UPDATE', [deviceId]);
    const dev = rows[0];
    if (!dev || dev.user_id !== userId) {
      const err = new Error('Device not found'); err.status = 404; err.code = 'NOT_FOUND'; throw err;
    }
    if (dev.status === 'revoked') {
      await conn.commit();
      return { deviceId, status: 'revoked', alreadyRevoked: true };
    }
    await conn.query("UPDATE vpn_devices SET status = 'revoked', updated_at = NOW() WHERE id = ?", [deviceId]);
    await conn.query('UPDATE device_public_keys SET active = 0 WHERE device_id = ?', [deviceId]);
    // Revoke sessions bound to this device so access tokens become unusable at next check/refresh.
    await conn.query('UPDATE user_sessions SET revoked_at = NOW() WHERE device_id = ? AND revoked_at IS NULL', [deviceId]);
    // Gateway peer revocation (M3): move assignments to REVOKING and queue
    // REVOKE_PEER operations in this same transaction. Offline gateways keep
    // REVOKING until the agent confirms; the job retries safely. If the M3
    // tables are not migrated yet, degrade to the pre-M3 behaviour (device
    // still revoked; peer removal pending migration) instead of failing.
    let gatewayRevocationOperationIds = [];
    try {
      gatewayRevocationOperationIds = await queueRevocationsForDevice(conn, { deviceId });
    } catch (e) {
      if (e && e.code === 'ER_NO_SUCH_TABLE') {
        console.warn('[devices] gateway peer tables missing (run migrations 0008); peer revocation queued nowhere');
      } else { throw e; }
    }
    await conn.query(
      `INSERT INTO security_audit_logs (id, actor_type, actor_id, action, target_type, target_id, meta_json)
       VALUES (?, 'user', ?, 'DEVICE_REVOKED', 'device', ?, ?)`,
      [newId(), userId, deviceId, JSON.stringify({ gatewayPeerRemovalRequired: true, gatewayRevocationOperationIds })]
    );
    await conn.commit();
    return { deviceId, status: 'revoked', gatewayPeerRemovalRequired: true, gatewayRevocationOperationIds };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
