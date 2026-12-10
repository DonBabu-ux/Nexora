import crypto from 'node:crypto';

// Mirror of backend/src/utils/gatewaySigning.js — contract v1.
// signingKey = sha256_hex(secret); canonical binds method/path/timestamp/
// nonce/sha256(body); signature = HMAC-SHA256 hex over the canonical string.
// Both implementations are anchored by the same fixed test vector.

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input ?? ''), 'utf8').digest('hex');
}

export function signingKeyFromSecret(secret) {
  return sha256Hex(String(secret));
}

export function canonicalGatewayRequest({method, path, timestamp, nonce, body = ''}) {
  return [
    String(method || '').toUpperCase(),
    String(path || ''),
    String(timestamp),
    String(nonce),
    sha256Hex(body == null ? '' : String(body)),
  ].join('\n');
}

export function signGatewayRequest(secret, req) {
  return crypto.createHmac('sha256', signingKeyFromSecret(secret))
    .update(canonicalGatewayRequest(req), 'utf8')
    .digest('hex');
}

export function newGatewayNonce() {
  return crypto.randomBytes(24).toString('base64url');
}
