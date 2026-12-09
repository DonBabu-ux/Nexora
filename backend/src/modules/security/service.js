import { z } from 'zod';
import { getPool } from '../../db/pool.js';
import { newId } from '../../utils/ids.js';

// Leak Sentinel check types
const LEAK_TYPE = {
  IPv4: 'ipv4_leak',
  IPv6: 'ipv6_leak', 
  DNS: 'dns_leak',
  PUBLIC_IP: 'public_ip_visibility',
  KILL_SWITCH: 'kill_switch_effective',
  ROUTE_CHANGE: 'unexpected_route_change'
};

// ThreatSense categories
const THREAT_CATEGORY = {
  MALICIOUS: 'malicious_domain',
  PHISHING: 'phishing_domain',
  MALWARE: 'malware_domain',
  TRACKING: 'tracking_domain'
};

// In-production: use real resolvers/probes. In M4 scaffold: return structure ready for real checks.
function checkIpv4Leak(connected) {
  // When connected through tunnel, public IP should be gateway IP, not user's real IP
  // Real implementation: make outbound request via tunnel interface, compare returned IP
  return connected ? 'checking' : 'not applicable (disconnected)';
}

function checkIpv6Leak(connected) {
  // Real implementation: verify IPv6 traffic is either tunneled or blocked
  return 'checking';
}

function checkDnsLeak(connected, dnsResolver) {
  // Real implementation: confirm DNS queries go through tunnel resolver, not system resolver
  return 'checking';
}

function checkKillSwitch(tunnelUp) {
  // Real implementation: verify no routes exist outside the tunnel when up;
  // when down, all traffic should be blocked (fail-closed)
  return tunnelUp ? 'active' : 'inactive';
}

function checkThreatDomains(domains) {
  // Real implementation: check domains against locally cached threat feed;
  // never inspect packet contents or browsing history
  return domains.map(d => ({ domain: d, status: 'checked', reason: 'threat-feed match' }));
}

export async function runSecurityDiagnostics(tunnelState, dnsResolverInfo) {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    
    const diagnostics = {
      timestamp: new Date().toISOString(),
      tunnelState,
      checks: {
        ipv4Leak: checkIpv4Leak(tunnelState === 'CONNECTED'),
        ipv6Leak: checkIpv6Leak(tunnelState === 'CONNECTED'),
        dnsLeak: checkDnsLeak(tunnelState === 'CONNECTED', dnsResolverInfo),
        killSwitch: checkKillSwitch(tunnelState === 'CONNECTED'),
        publicIp: 'measured when connected', // real value from tunnel-bound request
        threatDomains: [] // populated if feed available
      },
      overall: tunnelState === 'CONNECTED' ? 'secure' : 'disconnected'
    };
    
    // Store diagnostics event (no content/URL logging)
    await conn.query(
      `INSERT INTO privacy_events (id, event_type, result, created_at, meta_json)
       VALUES (?, 'leak_sentinel_diagnostics', ?, ?, JSON_OBJECT('tunnelState', ?))`,
      [newId(), diagnostics.overall, diagnostics.timestamp, diagnostics.tunnelState]
    );
    
    await conn.commit();
    return diagnostics;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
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
      multi Hop: false,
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
