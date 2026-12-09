import { z } from 'zod';
import { getPool } from '../../db/pool.js';
import { newId } from '../../utils/ids.js';

export const networkPreferencesSchema = z.object({
  preferredCountry: z.string().length(2).uppercase().optional(),
  autoRotate: z.boolean().default(false),
  rotationIntervalMinutes: z.number().int().min(1).optional(),
  mode: z.enum('everyday', 'fortress', 'maxPrivacy', 'economy').default('everyday'),
  dataBudgetMbPerDay: z.number().int().default(null).optional(),
});

export type NetworkPreferences = z.infer<typeof networkPreferencesSchema>;

export type NetworkStatus = {
  tunnelState: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'BLOCKED_FAIL_CLOSED';
  connected: boolean;
  currentCountry: string;
  currentExitIp: string;
  latencyMs: number;
  bytesSent: number;
  bytesReceived: number;
  threatsBlockedToday: number;
};

export async function getNetworkStatus(): Promise<NetworkStatus> {
  const pool = getPool();
  // Simplified status - in production this would query the actual VPN service state
  return {
    tunnelState: 'DISCONNECTED',
    connected: false,
    currentCountry: 'US',
    currentExitIp: 'unknown',
    latencyMs: 0,
    bytesSent: 0,
    bytesReceived: 0,
    threatsBlockedToday: 0,
  };
}

export async function getNetworkRecommendations(mode?: string, preferredCountry?: string): Promise<{ server: any; reason: string }[]> {
  const pool = getPool();
  const queries: any[] = [];

  if (mode && preferredCountry) {
    // Get recommended server in preferred country for this mode
    const server = await getRecommendedServer(mode, preferredCountry);
    if (server) {
      queries.push({
        server,
        reason: `Recommended ${mode} gateway in ${preferredCountry} with capacity score ${server.capacityScore}`,
      });
    }
  }

  // If no specific recommendations, get any recommended server
  if (queries.length === 0) {
    const server = await getRecommendedServer('everyday');
    if (server) {
      queries.push({
        server,
        reason: 'Recommended everyday gateway (best capacity available)',
      });
    }
  }

  return queries;
}

export async function setConnectionPreferences(prefs: NetworkPreferences): Promise<boolean> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // In production: update user preferences table
    // For now, just log and accept
    await conn.commit();
    return true;
  } catch (e) {
    await conn.rollback();
    console.error('Failed to set connection preferences:', e);
    return false;
  }
}
