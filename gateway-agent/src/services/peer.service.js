const WG_KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
const WG_INTERFACE_RE = /^[A-Za-z0-9_.-]{1,15}$/;
const ALLOWED_TYPES = new Set(['PROVISION_PEER', 'REVOKE_PEER']);
const ALLOWED_PAYLOAD_KEYS = new Set(['publicKey', 'tunnelAddress', 'wgInterface', 'exitId', 'purpose', 'linkId']);

function invalid(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function isValidIpv4(ip) {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255 && !(p.length > 1 && p.startsWith('0')));
}

export function sanitizeErrorMessage(message) {
  return String(message || 'operation failed').replace(/[\r\n]+/g, ' ').slice(0, 256);
}

/**
 * Validates a pulled operation envelope against THIS agent's identity and
 * deployment policy. Anything unexpected — another gateway's operation, an
 * expired operation, a private-key field, an unapproved interface, a
 * non-/32 address — is rejected before any local action is taken.
 */
export function validateOperationEnvelope(operation, {gatewayId, wgInterface, linkInterface = null, now = new Date()} = {}) {
  if (!operation || typeof operation !== 'object') throw invalid('INVALID_OPERATION', 'Operation envelope must be an object');
  if (!operation.operationId || typeof operation.operationId !== 'string') throw invalid('INVALID_OPERATION', 'Operation is missing operationId');
  if (!ALLOWED_TYPES.has(operation.type)) throw invalid('INVALID_OPERATION', `Unsupported operation type: ${operation.type}`);
  if (operation.contractVersion !== '1') throw invalid('UNSUPPORTED_CONTRACT_VERSION', `Unsupported contract version: ${operation.contractVersion}`);
  if (operation.gatewayId !== gatewayId) throw invalid('OPERATION_NOT_OWNED', 'Operation is addressed to a different gateway; refusing to apply it');
  if (operation.expiresAt) {
    const expiresAt = new Date(operation.expiresAt).getTime();
    if (!Number.isFinite(expiresAt) || expiresAt <= now.getTime()) {
      throw invalid('OPERATION_EXPIRED', 'Operation has expired');
    }
  }
  const payload = operation.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw invalid('INVALID_PAYLOAD', 'Operation payload must be an object');
  for (const key of Object.keys(payload)) {
    if (!ALLOWED_PAYLOAD_KEYS.has(key)) {
      // Includes any privateKey/presharedKey/command/interface-override field.
      throw invalid('FORBIDDEN_PAYLOAD_FIELD', `Forbidden payload field: ${key}`);
    }
  }
  if (!WG_KEY_RE.test(payload.publicKey || '')) throw invalid('INVALID_PAYLOAD', 'payload.publicKey must be a WireGuard public key (base64, 44 chars)');
  if (!/^\d{1,3}(\.\d{1,3}){3}\/32$/.test(payload.tunnelAddress || '') || !isValidIpv4(String(payload.tunnelAddress).slice(0, -3))) {
    throw invalid('INVALID_PAYLOAD', 'payload.tunnelAddress must be a single IPv4 /32 address');
  }
  const approvedInterfaces = [wgInterface, linkInterface].filter(Boolean);
  if (!WG_INTERFACE_RE.test(payload.wgInterface || '') || !approvedInterfaces.includes(payload.wgInterface)) {
    throw invalid('INTERFACE_NOT_APPROVED', `payload.wgInterface must be this agent's interface (${approvedInterfaces.join(' or ')})`);
  }
  if (payload.purpose === 'multihop-link' && !payload.linkId) {
    throw invalid('INVALID_PAYLOAD', 'multihop-link payloads must carry linkId');
  }
  if (payload.purpose !== undefined && payload.purpose !== 'client' && payload.purpose !== 'multihop-link') {
    throw invalid('INVALID_PAYLOAD', 'payload.purpose must be client or multihop-link');
  }
  return {
    operationId: operation.operationId,
    type: operation.type,
    payload: {
      publicKey: payload.publicKey,
      tunnelAddress: payload.tunnelAddress,
      wgInterface: payload.wgInterface,
      ...(payload.exitId ? {exitId: payload.exitId} : {}),
      ...(payload.purpose ? {purpose: payload.purpose} : {}),
      ...(payload.linkId ? {linkId: payload.linkId} : {}),
    },
  };
}

/**
 * Applies pulled operations through the WireGuard driver.
 * Driver failures are converted to FAILED acks (never thrown to the loop),
 * while validation failures are also FAILED acks with a precise code.
 * Validation of envelope identity happens in the caller-visible result.
 */
export class PeerService {
  constructor({driver, gatewayId, wgInterface, linkInterface = null}) {
    if (!driver) throw new Error('PeerService requires a WireGuard driver');
    this.driver = driver;
    this.gatewayId = gatewayId;
    this.wgInterface = wgInterface;
    this.linkInterface = linkInterface;
  }

  async applyOperation(operation, {now = new Date()} = {}) {
    let validated;
    try {
      validated = validateOperationEnvelope(operation, {gatewayId: this.gatewayId, wgInterface: this.wgInterface, linkInterface: this.linkInterface, now});
    } catch (e) {
      return {result: 'FAILED', errorCode: e.code || 'INVALID_OPERATION', errorMessage: sanitizeErrorMessage(e.message)};
    }
    try {
      if (validated.type === 'PROVISION_PEER') {
        await this.driver.provision(validated.payload);
      } else {
        await this.driver.revoke(validated.payload);
      }
      return {result: 'SUCCEEDED'};
    } catch (e) {
      return {
        result: 'FAILED',
        errorCode: e.code && typeof e.code === 'string' ? e.code.slice(0, 64) : 'WG_APPLY_FAILED',
        errorMessage: sanitizeErrorMessage(e.message),
      };
    }
  }
}
