// RouteShift Phase 3/4/7 contract tests (no DB required).
// Run: npm test   (node --test src/services/routingshift.service.test.js)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {rankCandidates, poolSizeFromPrefix, scoreCandidate} from './routingScore.service.js';
import {isGatewaySelectable, isGatewayVisibleTo, normalizeOwnership} from './servers.service.js';
import {enrolmentMessage, verifyEnrolmentSignature, createPrivateGatewaySchema} from './gatewayOwnership.service.js';

const NOW = Date.parse('2026-12-13T12:00:00Z');

function baseRow(overrides = {}) {
  return {
    id: 'GW1', status: 'active', wg_public_key: 'A'.repeat(43) + '=',
    capacity_score: 90, address_pool_cidr: '10.66.0.0/24',
    last_agent_seen_at: new Date(NOW - 10000).toISOString(),
    country_code: 'DE', city: 'Frankfurt', country_name: 'Germany',
    ownership_type: 'managed', owner_user_id: null, registration_status: 'verified',
    ...overrides,
  };
}

test('poolSizeFromPrefix excludes network, broadcast, and gateway host', () => {
  assert.equal(poolSizeFromPrefix(24), 253);
  assert.equal(poolSizeFromPrefix(30), 1);
  assert.equal(poolSizeFromPrefix(15), null);
});

test('scoring ranks a measured healthy low-latency gateway above a stale degraded one', () => {
  const fresh = baseRow({id: 'GW-FRESH'});
  const stale = baseRow({id: 'GW-STALE', capacity_score: 100, last_agent_seen_at: new Date(NOW - 3600_000).toISOString()});
  const ranked = rankCandidates([stale, fresh], {
    'GW-FRESH': {
      activePeers: 5, poolSize: 253, latencyMs: 30, packetLossPct: 0, healthStatus: 'healthy',
      healthRecordedAt: new Date(NOW - 60000).toISOString(), heartbeatAgeSec: 10,
    },
    'GW-STALE': {
      activePeers: 200, poolSize: 253, latencyMs: 400, packetLossPct: 20, healthStatus: 'degraded',
      healthRecordedAt: new Date(NOW - 3600_000).toISOString(), heartbeatAgeSec: 3600,
    },
  }, {now: NOW});
  assert.equal(ranked[0].id, 'GW-FRESH');
  assert.ok(ranked[0].routingScore > ranked[1].routingScore);
  assert.ok(ranked[0].scoreBreakdown.latency);
  assert.equal(ranked[1].scoreBreakdown.latency, undefined); // stale sample ignored, not invented
});

test('scoring is deterministic for identical candidates (no RAND)', () => {
  const a = baseRow({id: 'GW-A'});
  const b = baseRow({id: 'GW-B'});
  const ranked = rankCandidates([b, a], {}, {now: NOW});
  assert.deepEqual(ranked.map((r) => r.id), ['GW-A', 'GW-B']);
});

test('unmeasured candidate still gets a capacity/heartbeat-based score', () => {
  const {score, breakdown} = scoreCandidate(baseRow(), {}, {now: NOW});
  assert.ok(score > 0);
  assert.ok(breakdown.capacity);
  assert.equal(breakdown.latency, undefined);
});

test('visibility: managed is public, private is owner-only, operators oversee', () => {
  const priv = baseRow({ownership_type: 'private', owner_user_id: 'USER1', visibility: 'owner_only'});
  assert.equal(isGatewayVisibleTo(priv, {userId: 'USER2'}), false);
  assert.equal(isGatewayVisibleTo(priv, {userId: 'USER1'}), true);
  assert.equal(isGatewayVisibleTo(priv, {userId: 'USER2', role: 'operator'}), true);
  assert.equal(isGatewayVisibleTo(baseRow(), {userId: 'USER2'}), true);
});

test('selectable predicate enforces status, key, verification, freshness, ownership', () => {
  const priv = baseRow({ownership_type: 'private', owner_user_id: 'USER1', visibility: 'owner_only'});
  assert.equal(isGatewaySelectable(priv, {userId: 'USER1', now: NOW}), true);
  assert.equal(isGatewaySelectable(priv, {userId: 'USER2', now: NOW}), false);
  assert.equal(isGatewaySelectable(priv, {userId: 'USER1', ownership: 'managed', now: NOW}), false);
  assert.equal(isGatewaySelectable(baseRow({registration_status: 'pending_verification'}), {userId: 'USER1', now: NOW}), false);
  assert.equal(isGatewaySelectable(baseRow({registration_status: 'suspended'}), {userId: 'USER1', now: NOW}), false);
  assert.equal(isGatewaySelectable(baseRow({last_agent_seen_at: new Date(NOW - 999_000).toISOString()}), {userId: 'USER1', now: NOW}), false);
  assert.equal(isGatewaySelectable(baseRow({wg_public_key: null}), {userId: 'USER1', now: NOW}), false);
  assert.equal(isGatewaySelectable(baseRow({status: 'draining'}), {userId: 'USER1', now: NOW}), false);
});

test('pre-0010 rows normalize to managed/verified defaults', () => {
  const own = normalizeOwnership({id: 'GW1'});
  assert.equal(own.ownershipType, 'managed');
  assert.equal(own.registrationStatus, 'verified');
  assert.equal(own.ownerUserId, null);
});

function makeEd25519() {
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ed25519');
  const spki = publicKey.export({format: 'der', type: 'spki'});
  return {privateKey, rawPublicB64: spki.subarray(spki.length - 32).toString('base64')};
}

test('enrolment signature verifies only for the enrolment key/context', () => {
  const {privateKey, rawPublicB64} = makeEd25519();
  const other = makeEd25519();
  const msg = enrolmentMessage({gatewayId: 'GW1', agentPublicKey: rawPublicB64, nonce: 'nonce-1234567890abcdef'});
  const sig = crypto.sign(null, msg, privateKey).toString('base64');
  assert.equal(verifyEnrolmentSignature({agentPublicKeyB64: rawPublicB64, message: msg, signatureB64: sig}), true);
  // Wrong key, wrong message, and tampered signature all fail.
  assert.equal(verifyEnrolmentSignature({agentPublicKeyB64: other.rawPublicB64, message: msg, signatureB64: sig}), false);
  const wrongMsg = enrolmentMessage({gatewayId: 'GW2', agentPublicKey: rawPublicB64, nonce: 'nonce-1234567890abcdef'});
  assert.equal(verifyEnrolmentSignature({agentPublicKeyB64: rawPublicB64, message: wrongMsg, signatureB64: sig}), false);
  const tampered = Buffer.from(sig, 'base64'); tampered[0] ^= 1;
  assert.equal(verifyEnrolmentSignature({agentPublicKeyB64: rawPublicB64, message: msg, signatureB64: tampered.toString('base64')}), false);
});

test('createPrivateGatewaySchema requires a valid WireGuard key and defaults sane', () => {
  const ok = createPrivateGatewaySchema.parse({
    displayName: 'Home lab', locationId: 'LOC1', hostname: 'gw.example.com',
    publicIp: '203.0.113.10', wgPublicKey: 'A'.repeat(43) + '=',
  });
  assert.equal(ok.wgPort, 51820);
  assert.equal(ok.addressPoolCidr, '10.66.0.0/24');
  assert.throws(() => createPrivateGatewaySchema.parse({
    displayName: 'x', locationId: 'L', hostname: 'h', publicIp: '203.0.113.10', wgPublicKey: 'short',
  }));
  assert.throws(() => createPrivateGatewaySchema.parse({
    displayName: 'x', locationId: 'L', hostname: 'h', publicIp: 'not-an-ip', wgPublicKey: 'A'.repeat(43) + '=',
  }));
});
