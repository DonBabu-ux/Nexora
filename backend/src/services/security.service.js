import {getPool} from '../config/db.js';
import {newId} from '../utils/ids.js';
import {isGatewayAgentEligible} from './gatewayProvisioning.service.js';

/**
 * Server-side security diagnostics derived only from persisted control-plane
 * state (device registration, peer assignment, gateway agent freshness).
 * On-device probes (real exit IP, DNS/IPv6 leak measurement, kill-switch
 * behaviour) are explicitly reported as `not_run` — the server cannot
 * observe them and must never claim them.
 */
export async function runSecurityDiagnostics(userId) {
  const pool = getPool();
  const checks = {
    deviceRegistered: 'unknown',
    peerProvisioned: 'unknown',
    gatewayAgentOnline: 'unknown',
    ipv4Leak: 'not_run',
    ipv6Leak: 'not_run',
    dnsLeak: 'not_run',
    killSwitch: 'not_run',
    publicIp: 'not_run',
    threatDomains: 'not_run',
  };
  let serverCount = 0;

  try {
    const [dRows] = await pool.query(
      `SELECT 1 AS ok FROM vpn_devices d
       JOIN device_public_keys k ON k.device_id = d.id AND k.active = 1
       WHERE d.user_id = ? AND d.status = 'active' LIMIT 1`,
      [userId],
    );
    checks.deviceRegistered = dRows.length ? 'pass' : 'fail';
  } catch { /* table-less dev DBs stay 'unknown' */ }

  try {
    const [aRows] = await pool.query(
      `SELECT server_id FROM gateway_peer_assignments
       WHERE user_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [userId],
    );
    checks.peerProvisioned = aRows.length ? 'pass' : 'fail';
    if (aRows[0]) {
      const [sRows] = await pool.query(
        'SELECT wg_public_key, last_agent_seen_at FROM vpn_servers WHERE id = ? LIMIT 1',
        [aRows[0].server_id],
      );
      const srv = sRows[0];
      checks.gatewayAgentOnline = srv && isGatewayAgentEligible({wgPublicKey: srv.wg_public_key, lastAgentSeenAt: srv.last_agent_seen_at})
        ? 'pass' : 'fail';
    }
  } catch { /* stays 'unknown' */ }

  try {
    const [[c]] = await pool.query(`SELECT COUNT(*) AS c FROM vpn_servers WHERE status = 'active'`);
    serverCount = Number(c?.c || 0);
  } catch { /* ignore */ }

  const diagnostics = {
    timestamp: new Date().toISOString(),
    checks,
    activeGateways: serverCount,
    overall: checks.peerProvisioned === 'pass' ? 'provisioned' : 'not_provisioned',
    note: 'On-device leak/DNS/IPv6/kill-switch probes are not run by the server; see Android Leak Sentinel (M4).',
  };

  try {
    await pool.query(
      `INSERT INTO privacy_events (id, event_type, result, meta_json)
       VALUES (?, 'leak_sentinel_diagnostics', ?, ?)`,
      [newId(), diagnostics.overall,
       JSON.stringify({deviceRegistered: checks.deviceRegistered, peerProvisioned: checks.peerProvisioned, gatewayAgentOnline: checks.gatewayAgentOnline})],
    );
  } catch (e) {
    if (!e || e.code !== 'ER_NO_SUCH_TABLE') throw e;
  }
  return diagnostics;
}

export function validateMode(mode) {
  const validModes = ['everyday', 'fortress', 'maxPrivacy', 'economy'];
  if (!validModes.includes(mode)) {
    const err = new Error(`Invalid mode: ${mode}`);
    err.status = 400;
    err.code = 'INVALID_MODE';
    throw err;
  }
  return mode;
}

export function modeToPolicy(mode) {
  const policies = {
    everyday: {
      fullTunnel: true,
      killSwitch: false,
      leakProtection: true,
      threatFiltering: true,
      restrictLocalNetwork: false,
      restrictUnsolicitedInbound: false,
      fortress: false,
      dataBudget: null
    },
    fortress: {
      fullTunnel: true,
      killSwitch: true,
      leakProtection: true,
      threatFiltering: true,
      restrictLocalNetwork: true,
      restrictUnsolicitedInbound: true,
      fortress: true,
      dataBudget: null
    },
    maxPrivacy: {
      fullTunnel: true,
      killSwitch: true,
      leakProtection: true,
      threatFiltering: true,
      restrictLocalNetwork: true,
      restrictUnsolicitedInbound: true,
      fortress: false,
      dataBudget: null,
      multiHop: false,
      geoShift: true
    },
    economy: {
      fullTunnel: true,
      killSwitch: false,
      leakProtection: true,
      threatFiltering: true,
      restrictLocalNetwork: false,
      restrictUnsolicitedInbound: false,
      fortress: false,
      dataBudget: 1000 // MB per day default; user-configurable
    }
  };
  return policies[mode] || policies.everyday;
}
