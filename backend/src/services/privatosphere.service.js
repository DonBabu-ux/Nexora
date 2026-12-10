import crypto from 'node:crypto';
import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';

const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status; err.code = code;
  return err;
}

/**
 * PrivateSphere control-plane registry: private networks + trusted devices
 * persisted from the existing private_mesh_* tables. This manages membership
 * and mesh public keys only; actual peer-to-peer routing between devices
 * additionally requires gateway mesh configuration (documented limitation —
 * no routing is claimed here).
 */

async function getOrCreateOwnNetwork(conn, ownerUserId, networkName) {
  const [rows] = await conn.query(
    'SELECT * FROM private_mesh_networks WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
    [ownerUserId],
  );
  if (rows[0]) return rows[0];
  const id = newId();
  const meshPublicKey = crypto.randomBytes(32).toString('base64');
  await conn.query(
    `INSERT INTO private_mesh_networks (id, owner_user_id, network_name, mesh_public_key, member_count)
     VALUES (?, ?, ?, ?, 1)`,
    [id, ownerUserId, networkName || 'My Private Network', meshPublicKey],
  );
  const [created] = await conn.query('SELECT * FROM private_mesh_networks WHERE id = ? LIMIT 1', [id]);
  return created[0];
}

export async function createPrivateNetwork(ownerUserId, networkName) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const net = await getOrCreateOwnNetwork(conn, ownerUserId, networkName);
    await conn.commit();
    return {
      network_id: net.id, owner_user_id: net.owner_user_id, network_name: net.network_name,
      mesh_public_key: net.mesh_public_key, created_at: net.created_at, member_count: Number(net.member_count || 1),
      existing: true,
    };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function getPrivateNetwork(ownerUserId) {
  const pool = getPool();
  const [rows] = await pool.query(
    'SELECT * FROM private_mesh_networks WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 1',
    [ownerUserId],
  );
  const net = rows[0];
  if (!net) return null;
  const members = await listTrustedDevices(ownerUserId);
  return {
    network_id: net.id, owner_user_id: net.owner_user_id, network_name: net.network_name,
    mesh_public_key: net.mesh_public_key, created_at: net.created_at,
    member_count: Number(net.member_count || 1), members,
  };
}

export async function listTrustedDevices(ownerUserId) {
  const pool = getPool();
  const [rows] = await pool.query(
    `SELECT md.device_id, md.mesh_public_key, md.role, md.added_at, md.last_seen_at,
            d.device_label, d.platform, d.status AS device_status
     FROM private_mesh_devices md
     JOIN vpn_devices d ON d.id = md.device_id
     WHERE md.owner_user_id = ? ORDER BY md.added_at DESC`,
    [ownerUserId],
  );
  return rows.map((r) => ({
    device_id: r.device_id, mesh_public_key: r.mesh_public_key, role: r.role,
    added_at: r.added_at, last_seen_at: r.last_seen_at,
    device_label: r.device_label, platform: r.platform, device_status: r.device_status,
    owner_user_id: ownerUserId,
  }));
}

/**
 * Adds one of the caller's own registered devices to their private network.
 * Cross-account trust invites are intentionally not implemented here:
 * target_device_id must belong to the caller.
 */
export async function registerTrustedDevice({owner_user_id, target_device_id, mesh_public_key}) {
  if (!WG_KEY_RE.test(mesh_public_key || '')) {
    throw fail(400, 'INVALID_MESH_KEY', 'mesh_public_key must be a WireGuard-format public key (base64, 44 chars)');
  }
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [dRows] = await conn.query(
      'SELECT id, status FROM vpn_devices WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
      [target_device_id, owner_user_id],
    );
    if (!dRows[0]) throw fail(404, 'DEVICE_NOT_FOUND', 'Device not found for this user');
    if (dRows[0].status !== 'active') throw fail(409, 'DEVICE_NOT_ACTIVE', 'Device is not active');
    const net = await getOrCreateOwnNetwork(conn, owner_user_id);
    const [existing] = await conn.query(
      'SELECT * FROM private_mesh_devices WHERE owner_user_id = ? AND device_id = ? LIMIT 1 FOR UPDATE',
      [owner_user_id, target_device_id],
    );
    let row = existing[0];
    if (!row) {
      const id = newId();
      await conn.query(
        `INSERT INTO private_mesh_devices (id, owner_user_id, device_id, mesh_public_key, role, network_id)
         VALUES (?, ?, ?, ?, 'member', ?)`,
        [id, owner_user_id, target_device_id, mesh_public_key, net.id],
      );
      const [created] = await conn.query('SELECT * FROM private_mesh_devices WHERE id = ? LIMIT 1', [id]);
      row = created[0];
      await conn.query(
        `UPDATE private_mesh_networks SET member_count = (
           SELECT COUNT(*) + 1 FROM private_mesh_devices WHERE network_id = ?
         ) WHERE id = ?`,
        [net.id, net.id],
      );
    }
    await conn.commit();
    return {
      success: true,
      device: {
        device_id: row.device_id, mesh_public_key: row.mesh_public_key, role: row.role,
        added_at: row.added_at, last_seen_at: row.last_seen_at, owner_user_id,
      },
      network_id: net.id,
      message: 'Trusted device registered in private network registry (peer routing requires gateway mesh config)',
    };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function removeTrustedDevice(ownerUserId, targetDeviceId) {
  const pool = getPool();
  const [result] = await pool.query(
    'DELETE FROM private_mesh_devices WHERE owner_user_id = ? AND device_id = ?',
    [ownerUserId, targetDeviceId],
  );
  if (!result.affectedRows) throw fail(404, 'TRUSTED_DEVICE_NOT_FOUND', 'Trusted device not found');
  return {success: true, removed: targetDeviceId};
}
