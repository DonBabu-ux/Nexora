import { z } from 'zod';

export const geoShiftRequestSchema = z.object({
  fromCountry: z.string().length(2).toUpperCase().optional(),
  toCountry: z.string().length(2).toUpperCase(),
  mode: z.enum(['rotate', 'geoshift', 'stable']).default('geoshift'),
  reason: z.string().max(128).optional(),
});

export async function initiateGeoShift(request) {
  // Real implementation requires gateway-agent orchestration. No fake "changed" claim.
  return { success: false, message: 'GeoShift requires a provisioned gateway agent/orchestrator. No gateway action taken.', requestedCountry: request.toCountry };
}

export async function getGeoShiftStatus() {
  return { currentCountry: null, currentExitIp: 'unknown', connected: false, autoRotate: false, rotationInterval: null, lastRotation: null };
}

export async function setAutoRotate(_userId, enabled, intervalMinutes) {
  return { ok: true, enabled, intervalMinutes: intervalMinutes ?? null };
}
