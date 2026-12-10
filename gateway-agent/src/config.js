import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const WG_INTERFACE_RE = /^[A-Za-z0-9_.-]{1,15}$/;

function loadDotEnvFile() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    process.env.NEXORA_AGENT_ENV_FILE,
    path.join(process.cwd(), '.env'),
    path.join(here, '..', '.env'),
  ].filter(Boolean);
  for (const file of candidates) {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
    return;
  }
}

function num(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig() {
  loadDotEnvFile();
  const controlPlaneUrl = (process.env.CONTROL_PLANE_URL || '').replace(/\/+$/, '');
  const gatewayId = process.env.GATEWAY_ID || '';
  const gatewaySecret = process.env.GATEWAY_SECRET || '';
  const wgInterface = process.env.WG_INTERFACE || 'wg0';
  const mockWg = String(process.env.MOCK_WG || 'false').toLowerCase() === 'true';

  const problems = [];
  if (!controlPlaneUrl) problems.push('CONTROL_PLANE_URL is required');
  if (!gatewayId) problems.push('GATEWAY_ID is required');
  if (!gatewaySecret || gatewaySecret.length < 32) {
    problems.push('GATEWAY_SECRET is required and must be at least 32 characters (issued by a NEXORA admin)');
  }
  if (!WG_INTERFACE_RE.test(wgInterface)) problems.push(`WG_INTERFACE must match ${WG_INTERFACE_RE}`);
  if (problems.length) {
    throw new Error(`Invalid gateway-agent configuration: ${problems.join('; ')}`);
  }
  if (!mockWg && !controlPlaneUrl.startsWith('https://') && !controlPlaneUrl.startsWith('http://127.0.0.1') && !controlPlaneUrl.startsWith('http://localhost')) {
    console.warn('[gateway-agent] WARNING: CONTROL_PLANE_URL is not HTTPS; gateway credentials must only traverse TLS in production');
  }

  return {
    controlPlaneUrl,
    gatewayId,
    gatewaySecret,
    wgInterface,
    mockWg,
    wgUseSudo: String(process.env.WG_USE_SUDO || 'false').toLowerCase() === 'true',
    pollIntervalMs: num('POLL_INTERVAL_MS', 2000),
    heartbeatIntervalMs: num('HEARTBEAT_INTERVAL_MS', 30000),
    syncIntervalMs: num('SYNC_INTERVAL_MS', 120000),
    requestTimeoutMs: num('REQUEST_TIMEOUT_MS', 10000),
    agentVersion: process.env.AGENT_VERSION || '1.0.0',
  };
}
