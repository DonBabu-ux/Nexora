import { z } from 'zod';

export const networkPreferencesSchema = z.object({
  preferredCountry: z.string().length(2).toUpperCase().optional(),
  autoRotate: z.boolean().default(false),
  rotationIntervalMinutes: z.number().int().min(1).optional(),
  mode: z.enum(['everyday', 'fortress', 'maxPrivacy', 'economy']).default('everyday'),
  dataBudgetMbPerDay: z.number().int().nullable().optional(),
});

export async function getNetworkStatus() {
  return {
    tunnelState: 'DISCONNECTED',
    connected: false,
    currentCountry: null,
    currentExitIp: 'unknown',
    latencyMs: 0,
    bytesSent: 0,
    bytesReceived: 0,
    threatsBlockedToday: 0,
  };
}

export async function getNetworkPreferences(_userId) {
  return { preferredCountry: null, autoRotate: false, rotationIntervalMinutes: null, mode: 'everyday', dataBudgetMbPerDay: null };
}

export async function updateNetworkPreferences(_userId, body) {
  return { ok: true, preferences: body };
}
