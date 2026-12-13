import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * RouteShift Phase 4 enrolment bootstrap (agent side).
 *
 * The enrolment Ed25519 private key is generated on this host, stored 0600,
 * and never leaves it. Only the public key + a signature are sent. The
 * one-time enrolment secret is exchanged over TLS for the long-lived agent
 * credential, which is persisted back into the agent env file (0600) and
 * the bootstrap secret line is removed.
 */

export function loadOrCreateEnrolmentKey(keyFilePath) {
  if (fs.existsSync(keyFilePath)) {
    const pem = fs.readFileSync(keyFilePath, 'utf8');
    const privateKey = crypto.createPrivateKey(pem);
    return {privateKey, publicKeyB64: rawPublicKeyB64(privateKey)};
  }
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ed25519');
  const pem = privateKey.export({format: 'pem', type: 'pkcs8'});
  fs.mkdirSync(path.dirname(keyFilePath), {recursive: true});
  fs.writeFileSync(keyFilePath, pem, {mode: 0o600});
  try { fs.chmodSync(keyFilePath, 0o600); } catch { /* best effort on exotic FS */ }
  const spki = publicKey.export({format: 'der', type: 'spki'});
  return {privateKey, publicKeyB64: spki.subarray(spki.length - 32).toString('base64')};
}

function rawPublicKeyB64(privateKey) {
  const pub = crypto.createPublicKey(privateKey);
  const spki = pub.export({format: 'der', type: 'spki'});
  return spki.subarray(spki.length - 32).toString('base64');
}

export function enrolmentMessage({gatewayId, agentPublicKey, nonce}) {
  return Buffer.from(`kenya-konnect.gateway.enroll.v1:${gatewayId}:${agentPublicKey}:${nonce}`, 'utf8');
}

export function buildEnrolmentPayload({
  gatewayId,
  enrollmentSecret,
  keyPair,
  reportedWgPublicKey,
  agentVersion,
  wgInterface,
  addressPoolCidr,
  nonce = crypto.randomBytes(24).toString('base64url'),
}) {
  const message = enrolmentMessage({gatewayId, agentPublicKey: keyPair.publicKeyB64, nonce});
  const signature = crypto.sign(null, message, keyPair.privateKey).toString('base64');
  return {
    gatewayId,
    enrollmentSecret,
    agentPublicKey: keyPair.publicKeyB64,
    signature,
    nonce,
    reportedWgPublicKey,
    agentVersion,
    wgInterface,
    ...(addressPoolCidr ? {addressPoolCidr} : {}),
  };
}

/**
 * Persist the issued GATEWAY_SECRET into the agent env file (0600), removing
 * the consumed ENROLLMENT_SECRET line. Throws on failure: losing the issued
 * credential silently would strand the gateway (token is single-use).
 */
export function persistGatewaySecret(envFilePath, secret) {
  let lines = [];
  if (fs.existsSync(envFilePath)) {
    lines = fs.readFileSync(envFilePath, 'utf8').split('\n').filter((l) => l.trim().length);
  }
  lines = lines.filter((l) => !/^\s*(GATEWAY_SECRET|ENROLLMENT_SECRET)\s*=/.test(l));
  lines.push(`GATEWAY_SECRET=${secret}`);
  fs.mkdirSync(path.dirname(envFilePath), {recursive: true});
  fs.writeFileSync(envFilePath, `${lines.join('\n')}\n`, {mode: 0o600});
  try { fs.chmodSync(envFilePath, 0o600); } catch { /* best effort */ }
}
