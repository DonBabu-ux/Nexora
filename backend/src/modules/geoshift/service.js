import { z } from 'zod';
import { getPool } from '../../db/pool.js';
import { newId } from '../../utils/ids.js';

export const geoShiftRequestSchema = z.object({
  fromCountry: z.string().length(2).uppercase().optional(),
  toCountry: z.string().length(2).uppercase(),
  mode: z.enum('rotate', 'geoshift', 'stable').default('geoshift'),
  reason: z.string().max(128).optional(),
});

export type GeoShiftRequest = z.infer<typeof geoShiftRequestSchema>;

export type GeoShiftStatus = {
  currentCountry: string;
  currentExitIp: string;
  connected: boolean;
  autoRotate: boolean;
  rotationInterval: number | null;
  lastRotation: string | null;
};

export async function initiateGeoShift(request: GeoShiftRequest): Promise<{ success: boolean; message: string; newCountry?: string }> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Validate target country exists and is active
    const [locations]: any[] = await pool.query(
      'SELECT id, country_code, country_name FROM vpn_server_locations WHERE country_code = ? AND active = TRUE LIMIT 1',
      [request.toCountry]
    );

    if (locations.length === 0) {
      await conn.rollback();
      return { success: false, message: 'Target country not available or active' };
    }

    // If same as current, no-op but report
    // (In production, we'd check current device's assigned gateway)

    // Make-before-break: assign new peer, verify handshake, then cut old
    const assignmentId = newId();
    await conn.query(
      `INSERT INTO gateway_assignments (id, entry_server_id, exit_server_id, device_id, assigned_at)
       VALUES (?, NULL, ?, NULL, NOW())`,
      [assignmentId, locations[0].id]
    );

    // Simulate: new tunnel up, verify handshake
    // In production: gateway-agent applies new peer config; verify handshake traffic

    // Cut old peer (if any) - in production this would be the previous gateway_assignments row
    await conn.query(
      'UPDATE gateway_assignments SET ended_at = NOW() WHERE ended_at IS NULL LIMIT 1'
    );

    await conn.commit();

    return {
      success: true,
      message: `GeoShift to ${locations[0].country_name} initiated – make-before-break tunnel switch`,
      newCountry: locations[0].country_name,
    };
  } catch (e) {
    await conn.rollback();
    console.error('GeoShift failed:', e);
    return { success: false, message: 'GeoShift failed due to internal error' };
  } finally {
    conn.release();
  }
}

export async function getGeoShiftStatus(): Promise<GeoShiftStatus> {
  const pool = getPool();
  // Simplified: return current known state
  // In production: query gateway_assignments for current device, check active tunnels
  return {
    currentCountry: 'US',
    currentExitIp: 'unknown',
    connected: false,
    autoRotate: false,
    rotationInterval: null,
    lastRotation: null,
  };
}

export async function setRotationPolicy(enabled: boolean, intervalMinutes: number | null): Promise<boolean> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      'UPDATE user_settings SET auto_rotate = ?, rotation_interval = ? WHERE user_id = CURRENT_USER',
      [enabled, intervalMinutes]
    );
    await conn.commit();
    return true;
  } catch (e) {
    await conn.rollback();
    console.error('Failed to set rotation policy:', e);
    return false;
  } finally {
    conn.release();
  }
}
