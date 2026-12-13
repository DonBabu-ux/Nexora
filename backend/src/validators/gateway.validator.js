import {z} from 'zod';

export const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
export const WG_INTERFACE_RE = /^[A-Za-z0-9_.-]{1,15}$/;

// ---------- Agent request schemas (strict: unknown keys rejected) ----------

const strictObj = (shape) => z.object(shape).strict();

export const registerGatewaySchema = strictObj({
  agentVersion: z.string().min(1).max(64),
  wgInterface: z.string().regex(WG_INTERFACE_RE),
  addressPoolCidr: z.string().max(64).optional(),
});

export const gatewayExitReportSchema = z.object({
  label: z.string().min(1).max(128),
  ispName: z.string().max(128).optional(),
  countryCode: z.string().length(2).toUpperCase().optional(),
  city: z.string().max(64).optional(),
  publicIp: z.string().ip().optional(),
  egressInterface: z.string().regex(WG_INTERFACE_RE).optional(),
  capacityScore: z.number().int().min(0).max(100).optional(),
}).strict();

export const heartbeatSchema = strictObj({
  agentVersion: z.string().min(1).max(64),
  wgInterface: z.string().regex(WG_INTERFACE_RE),
  interfaceUp: z.boolean(),
  peerCount: z.number().int().min(0).max(100000),
  metrics: z.object({
    cpuPct: z.number().min(0).max(100).optional(),
    memPct: z.number().min(0).max(100).optional(),
    // Agent→control-plane round-trip sample (not client latency).
    latencyMs: z.number().min(0).optional(),
  }).strict().optional(),
  exits: z.array(gatewayExitReportSchema).max(16).optional(),
  reportedWgPublicKey: z.string().regex(WG_KEY_RE).optional(),
});

export const ackOperationSchema = strictObj({
  result: z.enum(['SUCCEEDED', 'FAILED']),
  errorCode: z.string().max(64).optional(),
  errorMessage: z.string().max(256).optional(),
});

export const syncPeersSchema = strictObj({
  wgInterface: z.string().regex(WG_INTERFACE_RE),
  peers: z.array(z.object({
    publicKey: z.string().regex(WG_KEY_RE),
    allowedIps: z.array(z.string().max(64)).max(8).default([]),
  }).strict()).max(5000),
});

export const reportStatusSchema = strictObj({
  agentVersion: z.string().min(1).max(64),
  wgInterface: z.string().regex(WG_INTERFACE_RE),
  interfaceUp: z.boolean(),
  peerCount: z.number().int().min(0).max(100000),
  metrics: heartbeatSchema.shape.metrics.optional(),
  peers: syncPeersSchema.shape.peers.optional(),
});

export const createCredentialSchema = strictObj({
  label: z.string().max(128).optional(),
});

// ---------- IPv4 / CIDR helpers (pure, unit-testable) ----------

export function parseIpv4(ip) {
  if (typeof ip !== 'string') return null;
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255 || String(n) !== String(Number(p))) return null;
    // Reject non-canonical leading zeros ("010") to avoid ambiguous forms.
    if (p.length > 1 && p.startsWith('0')) return null;
    octets.push(n);
  }
  return octets;
}

export function ipv4ToInt(ip) {
  const o = parseIpv4(ip);
  if (!o) return null;
  return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}

export function intToIpv4(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function parseCidr(cidr) {
  if (typeof cidr !== 'string') return null;
  const [ip, prefixStr, ...rest] = cidr.split('/');
  if (rest.length || prefixStr === undefined || !/^\d{1,2}$/.test(prefixStr)) return null;
  const prefix = Number(prefixStr);
  if (prefix < 0 || prefix > 32) return null;
  const base = ipv4ToInt(ip);
  if (base === null) return null;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (base & mask) >>> 0;
  return {network, prefix, mask, broadcast: (network | (~mask >>> 0)) >>> 0};
}

export function isIpInCidr(ip, cidr) {
  const parsed = typeof cidr === 'string' ? parseCidr(cidr) : cidr;
  const n = ipv4ToInt(ip);
  if (!parsed || n === null) return false;
  return ((n & parsed.mask) >>> 0) === parsed.network;
}

/**
 * Allocatable host addresses of a pool, lowest first. The network address,
 * broadcast address, and the first host (.1, the gateway itself) are never
 * handed to a client peer. Pools must be /16..​/30 to be usable.
 */
export function tunnelAddressCandidates(cidr, limit = 100000) {
  const parsed = parseCidr(cidr);
  if (!parsed) throw new Error(`Invalid address pool CIDR: ${cidr}`);
  if (parsed.prefix < 16 || parsed.prefix > 30) {
    throw new Error(`Address pool CIDR prefix must be between /16 and /30: ${cidr}`);
  }
  const out = [];
  for (let n = (parsed.network + 2) >>> 0; n < parsed.broadcast && out.length < limit; n++) {
    out.push(intToIpv4(n));
  }
  return out;
}

// ---------- Provision payload validation (agent-side mirror semantics) ----------

const provisionPayloadSchema = strictObj({
  publicKey: z.string().regex(WG_KEY_RE),
  tunnelAddress: z.string().max(64),
  wgInterface: z.string().regex(WG_INTERFACE_RE),
  // RouteShift Phase 5/6 optional routing annotations. The agent treats
  // exitId as informational routing intent (host policy routing decides the
  // egress); purpose marks gateway-to-gateway link peers vs client peers.
  exitId: z.string().min(1).max(64).optional(),
  purpose: z.enum(['client', 'multihop-link']).optional(),
  linkId: z.string().min(1).max(64).optional(),
});

/**
 * Validates a PROVISION_PEER/REVOKE_PEER payload before it is queued/described.
 * Rejects private-key fields, non-/32 addresses, addresses outside the
 * gateway pool, and network/broadcast/gateway addresses.
 */
export function validatePeerPayload(payload, {addressPoolCidr, wgInterface} = {}) {
  if (payload && typeof payload === 'object') {
    for (const banned of ['privateKey', 'PrivateKey', 'presharedKey', 'PresharedKey']) {
      if (banned in payload) {
        const err = new Error(`Forbidden field in peer payload: ${banned}`);
        err.status = 400; err.code = 'FORBIDDEN_PEER_FIELD'; throw err;
      }
    }
  }
  const parsed = provisionPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(`Invalid peer payload: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    err.status = 400; err.code = 'INVALID_PEER_PAYLOAD'; throw err;
  }
  const {publicKey, tunnelAddress, wgInterface: iface, exitId, purpose, linkId} = parsed.data;
  if (wgInterface && iface !== wgInterface) {
    const err = new Error('Peer payload interface does not match gateway interface');
    err.status = 400; err.code = 'INTERFACE_MISMATCH'; throw err;
  }
  if (!/^\d{1,3}(\.\d{1,3}){3}\/32$/.test(tunnelAddress)) {
    const err = new Error('tunnelAddress must be a single IPv4 /32 address');
    err.status = 400; err.code = 'INVALID_TUNNEL_ADDRESS'; throw err;
  }
  const ip = tunnelAddress.slice(0, -3);
  if (addressPoolCidr) {
    const pool = parseCidr(addressPoolCidr);
    if (!pool) {
      const err = new Error(`Gateway address pool is not a valid CIDR: ${addressPoolCidr}`);
      err.status = 503; err.code = 'GATEWAY_POOL_INVALID'; throw err;
    }
    const n = ipv4ToInt(ip);
    const reserved = n === pool.network || n === pool.broadcast || n === ((pool.network + 1) >>> 0);
    if (n === null || !isIpInCidr(ip, pool) || reserved) {
      const err = new Error('tunnelAddress is outside the gateway address pool or reserved');
      err.status = 400; err.code = 'ADDRESS_NOT_IN_POOL'; throw err;
    }
  }
  return {
    publicKey,
    tunnelAddress,
    wgInterface: iface,
    ...(exitId ? {exitId} : {}),
    ...(purpose ? {purpose} : {}),
    ...(linkId ? {linkId} : {}),
  };
}
