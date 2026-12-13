// RouteShift agent tests: enrolment payload signing/persistence shape,
// multihop-link + exit payload acceptance, interface approval.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {loadOrCreateEnrolmentKey, buildEnrolmentPayload, persistGatewaySecret} from '../src/enrolment.js';
import {MockWireGuard} from '../src/services/wireguard.service.js';
import {PeerService, validateOperationEnvelope} from '../src/services/peer.service.js';

const PUB1 = Buffer.alloc(32, 1).toString('base64');
const GATEWAY = '01GATEWAY0000000000000000';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kk-agent-test-'));
}

test('enrolment keypair is generated once, persisted 0600, and stable', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'enroll-key.pem');
  const first = loadOrCreateEnrolmentKey(file);
  const second = loadOrCreateEnrolmentKey(file);
  assert.equal(first.publicKeyB64, second.publicKeyB64);
  assert.match(first.publicKeyB64, /^[A-Za-z0-9+/]{43}=$/);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('enrolment payload signature verifies against the enrolment public key', () => {
  const dir = tmpDir();
  const keyPair = loadOrCreateEnrolmentKey(path.join(dir, 'k.pem'));
  const payload = buildEnrolmentPayload({
    gatewayId: GATEWAY,
    enrollmentSecret: 'x'.repeat(43),
    keyPair,
    reportedWgPublicKey: PUB1,
    agentVersion: '1.0.0',
    wgInterface: 'wg0',
    nonce: 'fixed-nonce-1234567890',
  });
  const pub = Buffer.from(keyPair.publicKeyB64, 'base64');
  const der = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub]);
  const key = crypto.createPublicKey({key: der, format: 'der', type: 'spki'});
  const message = Buffer.from(`kenya-konnect.gateway.enroll.v1:${GATEWAY}:${keyPair.publicKeyB64}:fixed-nonce-1234567890`, 'utf8');
  assert.equal(crypto.verify(null, message, key, Buffer.from(payload.signature, 'base64')), true);
  assert.equal(payload.reportedWgPublicKey, PUB1);
});

test('persistGatewaySecret writes GATEWAY_SECRET and removes ENROLLMENT_SECRET (0600)', () => {
  const dir = tmpDir();
  const envFile = path.join(dir, '.env');
  fs.writeFileSync(envFile, 'ENROLLMENT_SECRET=old-secret-value-1234567890\nCONTROL_PLANE_URL=https://example.com\n', {mode: 0o600});
  persistGatewaySecret(envFile, 'issued-secret-1234567890abcdef');
  const text = fs.readFileSync(envFile, 'utf8');
  assert.match(text, /GATEWAY_SECRET=issued-secret-1234567890abcdef/);
  assert.doesNotMatch(text, /ENROLLMENT_SECRET/);
  assert.match(text, /CONTROL_PLANE_URL=https:\/\/example\.com/);
  assert.equal(fs.statSync(envFile).mode & 0o777, 0o600);
});

function envelope(payloadOverrides = {}, opOverrides = {}) {
  return {
    operationId: '01OP000000000000000000009',
    type: 'PROVISION_PEER',
    contractVersion: '1',
    gatewayId: GATEWAY,
    expiresAt: new Date(Date.now() + 600000).toISOString(),
    payload: {publicKey: PUB1, tunnelAddress: '100.64.1.2/32', wgInterface: 'wg-link0', purpose: 'multihop-link', linkId: 'LINK1', ...payloadOverrides},
    ...opOverrides,
  };
}

test('multihop-link envelope accepted only on approved link interface', () => {
  const ok = validateOperationEnvelope(envelope(), {gatewayId: GATEWAY, wgInterface: 'wg0', linkInterface: 'wg-link0'});
  assert.equal(ok.payload.purpose, 'multihop-link');
  assert.equal(ok.payload.linkId, 'LINK1');
  assert.throws(
    () => validateOperationEnvelope(envelope(), {gatewayId: GATEWAY, wgInterface: 'wg0'}),
    (e) => e.code === 'INTERFACE_NOT_APPROVED',
  );
  // Link payload without linkId is rejected.
  assert.throws(
    () => validateOperationEnvelope(envelope({linkId: undefined}), {gatewayId: GATEWAY, wgInterface: 'wg0', linkInterface: 'wg-link0'}),
    (e) => e.code === 'INVALID_PAYLOAD',
  );
});

test('client envelope may carry exitId; unknown fields still rejected', () => {
  const client = envelope({tunnelAddress: '10.66.0.2/32', wgInterface: 'wg0', purpose: undefined, linkId: undefined, exitId: 'EXIT1'});
  const ok = validateOperationEnvelope(client, {gatewayId: GATEWAY, wgInterface: 'wg0'});
  assert.equal(ok.payload.exitId, 'EXIT1');
  assert.throws(
    () => validateOperationEnvelope(envelope({command: 'rm -rf /'}), {gatewayId: GATEWAY, wgInterface: 'wg0', linkInterface: 'wg-link0'}),
    (e) => e.code === 'FORBIDDEN_PAYLOAD_FIELD',
  );
});

test('PeerService applies link peers to the mock link table, not client sync', async () => {
  const driver = new MockWireGuard();
  const svc = new PeerService({driver, gatewayId: GATEWAY, wgInterface: 'wg0', linkInterface: 'wg-link0'});
  const ack = await svc.applyOperation(envelope());
  assert.equal(ack.result, 'SUCCEEDED');
  assert.equal((await driver.listLinkPeers()).length, 1);
  assert.equal((await driver.listPeers()).length, 0);
  const revoke = await svc.applyOperation(envelope({}, {type: 'REVOKE_PEER'}));
  assert.equal(revoke.result, 'SUCCEEDED');
  assert.equal((await driver.listLinkPeers()).length, 0);
});
