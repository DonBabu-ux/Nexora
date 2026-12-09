import { z } from 'zod';
import { getPool } from '../../db/pool.js';
import { newId } from '../../utils/ids.js';

// Trusted device mesh ACL
export type TrustedDevice = {
  device_id: string;
  mesh_public_key: string; // derived from on-device Ed25519 private key
  role: 'owner' | 'member' | 'guest';
  added_at: string;
  last_seen_at: string | null;
};

export type PrivateNetwork = {
  network_id: string;
  owner_user_id: string;
  network_name: string;
  mesh_public_key: string; // root public key for the mesh
  created_at: string;
  member_count: number;
};

// Register a trusted device to owner's mesh ACL
export type RegisterTrustedDevice = {
  owner_user_id: string;
  target_device_id: string;
  mesh_public_key: string;
};

export async function registerTrustedDevice({ owner_user_id, target_device_id, mesh_public_key }: RegisterTrustedDevice): Promise<{ success: boolean; device: TrustedDevice | null; message: string }> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    
    // Check if device already registered
    const [existing]: any[] = await pool.query(
      'SELECT * FROM private_mesh_devices WHERE device_id = ? AND owner_user_id = ? LIMIT 1',
      [target_device_id, owner_user_id]
    );
    
    if (existing.length > 0) {
      await conn.rollback();
      return { success: false, device: null, message: 'Device already registered to this owner' };
    }
    
    const deviceId = newId();
    const now = new Date().toISOString();
    
    await conn.query(
      `INSERT INTO private_mesh_devices (id, owner_user_id, device_id, mesh_public_key, role, added_at, last_seen_at)
       VALUES (?, ?, ?, ?, 'guest', ?, ?)`,
      [newId(), owner_user_id, target_device_id, mesh_public_key, now, null]
    );
    
    await conn.commit();
    
    return {
      success: true,
      device: {
        device_id: target_device_id,
        mesh_public_key: mesh_public_key,
        role: 'guest',
        added_at: now,
        last_seen_at: null,
      },
      message: 'Trusted device registered successfully',
    };
  } catch (e) {
    await conn.rollback();
    console.error('Failed to register trusted device:', e);
    return { success: false, device: null, message: 'Internal error registering trusted device' };
  } finally {
    conn.release();
  }
}

// Send private mesh message (between devices on same mesh network)
export type PrivateMessage = {
  network_id: string;
  from_device_id: string;
  to_device_id: string;
  encrypted_payload: string; // base64-encoded, encrypted with recipient's mesh public key
  sent_at: string;
};

export async function sendPrivateMessage({ network_id, from_device_id, to_device_id, encrypted_payload }: PrivateMessage): Promise<{ success: boolean; message: string; delivered: boolean }> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    
    // Check both devices are in same network ACL
    const [fromDevice]: any[] = await pool.query(
      'SELECT * FROM private_mesh_devices WHERE device_id = ? AND network_id = ? LIMIT 1',
      [from_device_id, network_id]
    );
    const [toDevice]: any[] = await pool.query(
      'SELECT * FROM private_mesh_devices WHERE device_id = ? AND network_id = ? LIMIT 1',
      [to_device_id, network_id]
    );
    
    if (fromDevice.length === 0 || toDevice.length === 0) {
      await conn.rollback();
      return { success: false, message: 'One or both devices not in this mesh network', delivered: false };
    }
    
    // In production: deliver via direct device-to-device connection (e.g., Bluetooth, LAN, P2P)
    // Scaffold: log the message attempt; real delivery is out of scope for M6
    const sentAt = new Date().toISOString();
    
    await conn.commit();
    
    // Simulate: not directly delivered in this scaffold (requires P2P infrastructure)
    // but record the attempt
    return {
      success: true,
      message: 'Message sent to mesh network (delivery requires P2P connection)',
      delivered: false, // scaffold: delivery not guaranteed without P2P infra
    };
  } catch (e) {
    await conn.rollback();
    console.error('Failed to send private message:', e);
    return { success: false, message: 'Internal error sending private message', delivered: false };
  } finally {
    conn.release();
  }
}

// Get device connection status
export type DeviceStatus = {
  device_id: string;
  online: boolean;
  last_seen_at: string | null;
  network_id: string | null;
};

export async function getDeviceStatus(deviceId: string): Promise<DeviceStatus | null> {
  const pool = getPool();
  const [rows: any[]] = await pool.query(
    `SELECT device_id, last_seen_at FROM private_mesh_devices WHERE device_id = LIMIT 1`,
    [deviceId]
  );
  
  if (rows.length === 0) return null;
  
  return {
    device_id: rows[0].device_id,
    online: rows[0].last_seen_at && new Date().getTime() - new Date(rows[0].last_seen_at).getTime() < 300000, // 5 min
    last_seen_at: rows[0].last_seen_at,
    network_id: rows[0].network_id,
  };
}

// Create a private network (mesh)
export async function createPrivateNetwork(ownerUserId: string, networkName: string): Promise<{ success: boolean; network: PrivateNetwork | null; message: string }> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    
    const networkId = newId();
    const now = new Date().toISOString();
    
    await conn.query(
      `INSERT INTO private_mesh_networks (id, owner_user_id, network_name, mesh_public_key, created_at, member_count)
       VALUES (?, ?, ?, ?, NOW(), 1)`,
      [networkId, ownerUserId, networkName, `mesh-key-${networkId}`] // root mesh key
    );
    
    // Auto-register owner as member
    await conn.query(
      `INSERT INTO private_mesh_devices (id, owner_user_id, device_id, mesh_public_key, role, added_at, last_seen_at)
       VALUES (?, ?, ?, ?, 'owner', ?, NOW())`,
      [newId(), ownerUserId, ownerUserId, `mesh-key-${networkId}`, now]
    );
    
    await conn.commit();
    
    return {
      success: true,
      network: {
        network_id: networkId,
        owner_user_id: ownerUserId,
        network_name: networkName,
        mesh_public_key: `mesh-key-${networkId}`,
        created_at: now,
        member_count: 1,
      },
      message: 'Private network created successfully',
    };
  } catch (e) {
    await conn.rollback();
    console.error('Failed to create private network:', e);
    return { success: false, network: null, message: 'Internal error creating private network' };
  } finally {
    conn.release();
  }
}

// List user's private networks
export async function listPrivateNetworks(userId: string): Promise{ success: boolean; networks: PrivateNetwork[]; message: string }> {
  const pool = getPool();
  const [rows: any[]] = await pool.query(
    `SELECT id, owner_user_id, network_name, mesh_public_key, created_at, member_count FROM private_mesh_networks WHERE owner_user_id = ?`,
    [userId]
  );
  
  const networks: PrivateNetwork[] = rows.map((row: any) => ({
    network_id: row.id,
    owner_user_id: row.owner_user_id,
    network_name: row.network_name,
    mesh_public_key: row.mesh_public_key,
    created_at: row.created_at,
    member_count: row.member_count,
  }));
  
  return {
    success: true,
    networks,
    message: 'Your private networks loaded successfully',
  };
}

// Add member to network
export async function addMemberToNetwork(networkId: string, deviceId: string): Promise<{ success: boolean; message: string }> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    
    // Check network exists
    const [network]: any[] = await pool.query(
      'SELECT * FROM private_mesh_networks WHERE id = LIMIT 1',
      [networkId]
    );
    
    if (network.length === 0) {
      await conn.rollback();
      return { success: false, message: 'Network not found' };
    }
    
    // Check device is registered in system
    const [device]: any[] = await pool.query(
      'SELECT * FROM private_mesh_devices WHERE device_id = LIMIT 1',
      [deviceId]
    );
    
    if (device.length === 0) {
      await conn.rollback();
      return { success: false, message: 'Device not registered in system' };
    }
    
    // Check device not already in network
    const [already]: any[] = await pool.query(
      'SELECT * FROM private_mesh_devices WHERE network_id = ? AND device_id = LIMIT 1',
      [networkId, deviceId]
    );
    
    if (already.length > 0) {
      await conn.rollback();
      return { success: false, message: 'Device already a member of this network' };
    }
    
    await conn.query(
      `INSERT INTO private_mesh_devices (id, owner_user_id, device_id, mesh_public_key, role, added_at, last_seen_at)
       VALUES (?, ?, ?, ?, 'member', NOW(), NULL)`,
      [newId(), networkId, deviceId, `mesh-key-${networkId}`]
    );
    
    // Update member count
    await conn.query(
      `UPDATE private_mesh_networks SET member_count = member_count + 1 WHERE id = ?`,
      [networkId]
    );
    
    await conn.commit();
    return { success: true, message: 'Device added to network successfully' };
  } catch (e) {
    await conn.rollback();
    console.error('Failed to add member to network:', e);
    return { success: false, message: 'Internal error adding member to network' };
  } finally {
    conn.release();
  }
}
