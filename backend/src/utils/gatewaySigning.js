import crypto from 'node:crypto';
import {sha256Hex} from './crypto.js';

export {sha256Hex};

// Gateway-agent request signing (contract v1, see docs/GATEWAY_AGENT_CONTRACT.md).
// The database stores sha256(secret) per credential. Both agent and server
// derive the HMAC key the same way: sha256_hex(secret) as key bytes. The
// server therefore never needs the raw secret, and the raw secret is never
// stored. Canonical string binds method, path, timestamp, nonce and body hash.

export function signingKeyFromSecret(secret) {
  return sha256Hex(String(secret));
}

export function canonicalGatewayRequest({method, path, timestamp, nonce, body = ''}) {
  const bodyRaw = body == null ? '' : String(body);
  return [
    String(method || '').toUpperCase(),
    String(path || ''),
    String(timestamp),
    String(nonce),
    sha256Hex(bodyRaw),
  ].join('\n');
}

export function signGatewayRequestWithKey(signingKeyHashHex, req) {
  return crypto.createHmac('sha256', String(signingKeyHashHex))
    .update(canonicalGatewayRequest(req), 'utf8')
    .digest('hex');
}

export function signGatewayRequest(secret, req) {
  return signGatewayRequestWithKey(signingKeyFromSecret(secret), req);
}

export function verifyGatewaySignatureWithKey(signingKeyHashHex, req, signatureHex) {
  if (!signatureHex || typeof signatureHex !== 'string') return false;
  let expected;
  let presented;
  try {
    expected = Buffer.from(signGatewayRequestWithKey(signingKeyHashHex, req), 'hex');
    presented = Buffer.from(signatureHex.trim().toLowerCase(), 'hex');
  } catch {
    return false;
  }
  if (!expected.length || expected.length !== presented.length) return false;
  return crypto.timingSafeEqual(expected, presented);
}

export function isTimestampFresh(timestamp, nowSeconds, maxSkewSeconds = 300) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  return Math.abs(nowSeconds - ts) <= maxSkewSeconds;
}

export function newGatewayNonce() {
  return crypto.randomBytes(24).toString('base64url');
}

export function newGatewaySecret() {
  return crypto.randomBytes(48).toString('base64url');
}
