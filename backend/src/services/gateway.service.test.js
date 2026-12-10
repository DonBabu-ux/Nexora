// M3 gateway contract tests (no DB / no live gateway required).
// Covers signing, replay-window timestamp checks, peer payload/CIDR
// validation, reconciliation planning, timeout decisions, eligibility,
// assignment waiting, and agent-client <-> backend-verifier interop.
// Run: npm test
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  signGatewayRequest,
  verifyGatewaySignatureWithKey,
  signingKeyFromSecret,
  isTimestampFresh,
} from '../utils/gatewaySigning.js';
import {
  parseCidr,
  tunnelAddressCandidates,
  validatePeerPayload,
} from '../validators/gateway.validator.js';
import {planReconciliation} from './gatewaySync.service.js';
import {decideTimeoutAction} from '../jobs/gatewayProvisioning.job.js';
import {isGatewayAgentEligible, waitForAssignmentActive} from './gatewayProvisioning.service.js';
import {ControlPlaneClient} from '../../../gateway-agent/src/controlPlane.js';

const SECRET = 'test-gateway-secret-at-least-32-chars-long!!';
const PUB = Buffer.alloc(32, 7).toString('base64');

test('gateway signature verifies; tampered body/path/signature do not', () => {
  const req = {
    method: 'POST',
    path: '/api/v1/gateway-agent/v1/heartbeat',
    timestamp: '1767225600',
    nonce: 'nonce-value-1234567890',
    body: '{"interfaceUp":true}',
  };
  const sig = signGatewayRequest(SECRET, req);
  const keyHash = signingKeyFromSecret(SECRET);
  assert.equal(verifyGatewaySignatureWithKey(keyHash, req, sig), true);
  assert.equal(verifyGatewaySignatureWithKey(keyHash, {...req, body: '{"interfaceUp":false}'}, sig), false);
  assert.equal(verifyGatewaySignatureWithKey(keyHash, {...req, path: '/api/v1/gateway-agent/v1/register'}, sig), false);
  assert.equal(verifyGatewaySignatureWithKey(keyHash, req, '00'.repeat(32)), false);
  assert.equal(verifyGatewaySignatureWithKey(keyHash, req, 'nothex'), false);
  // A different gateway's secret must not verify.
  const other = signGatewayRequest('another-secret-that-is-also-long-enough!', req);
  assert.equal(verifyGatewaySignatureWithKey(keyHash, req, other), false);
});

test('timestamp freshness window is enforced (±300s)', () => {
  const now = 1767225600;
  assert.equal(isTimestampFresh(String(now), now), true);
  assert.equal(isTimestampFresh(String(now - 300), now), true);
  assert.equal(isTimestampFresh(String(now - 301), now), false);
  assert.equal(isTimestampFresh(String(now + 301), now), false);
  assert.equal(isTimestampFresh('not-a-number', now), false);
});

test('agent ControlPlaneClient signatures verify with the backend verifier (interop)', async () => {
  let captured;
  const client = new ControlPlaneClient({
    baseUrl: 'http://127.0.0.1:3000',
    gatewayId: '01GATEWAY0000000000000000',
    secret: SECRET,
    fetchImpl: async (url, init) => {
      captured = {url: new URL(url).pathname, init};
      return {ok: true, status: 200, text: async () => '{"operation":null}'};
    },
    nowFn: () => 1767225600000,
    nonceFn: () => 'interop-nonce-123456789',
  });
  await client.heartbeat({agentVersion: '1.0.0', wgInterface: 'wg0', interfaceUp: true, peerCount: 0});
  const ok = verifyGatewaySignatureWithKey(
    signingKeyFromSecret(SECRET),
    {
      method: 'POST',
      path: captured.url,
      timestamp: captured.init.headers['x-nexora-timestamp'],
      nonce: captured.init.headers['x-nexora-nonce'],
      body: captured.init.body,
    },
    captured.init.headers['x-nexora-signature'],
  );
  assert.equal(ok, true);
});

test('tunnel address candidates skip network, gateway (.1) and broadcast', () => {
  const parsed = parseCidr('10.66.0.0/24');
  assert.equal(parsed.prefix, 24);
  const candidates = tunnelAddressCandidates('10.66.0.0/24', 3);
  assert.deepEqual(candidates, ['10.66.0.2', '10.66.0.3', '10.66.0.4']);
  assert.equal(parseCidr('10.66.0.0/33'), null);
  assert.equal(parseCidr('not-a-cidr'), null);
  assert.throws(() => tunnelAddressCandidates('10.66.0.0/31'), /between \/16 and \/30/);
});

test('validatePeerPayload accepts in-pool /32 and rejects unsafe payloads', () => {
  const opts = {addressPoolCidr: '10.66.0.0/24', wgInterface: 'wg0'};
  const good = {publicKey: PUB, tunnelAddress: '10.66.0.2/32', wgInterface: 'wg0'};
  assert.deepEqual(validatePeerPayload(good, opts), good);
  assert.throws(() => validatePeerPayload({...good, privateKey: 'x'}, opts), /Forbidden field/);
  assert.throws(() => validatePeerPayload({...good, PresharedKey: 'x'}, opts), /Forbidden field/);
  assert.throws(() => validatePeerPayload({...good, tunnelAddress: '10.66.1.2/32'}, opts), /outside the gateway address pool/);
  assert.throws(() => validatePeerPayload({...good, tunnelAddress: '10.66.0.1/32'}, opts), /reserved/);
  assert.throws(() => validatePeerPayload({...good, tunnelAddress: '10.66.0.0/32'}, opts), /reserved/);
  assert.throws(() => validatePeerPayload({...good, tunnelAddress: '10.66.0.255/32'}, opts), /reserved/);
  assert.throws(() => validatePeerPayload({...good, tunnelAddress: '0.0.0.0/0'}, opts), /single IPv4 \/32/);
  assert.throws(() => validatePeerPayload({...good, wgInterface: 'wg1'}, opts), /interface does not match/);
  assert.throws(() => validatePeerPayload({...good, publicKey: 'bad'}, opts), /Invalid peer payload/);
});

test('reconciliation: UNKNOWN present promotes, ACTIVE missing/wrong-address re-provisions', () => {
  const desired = [
    {id: 'a1', publicKey: PUB, tunnelAddress: '10.66.0.2/32', status: 'UNKNOWN'},
    {id: 'a2', publicKey: Buffer.alloc(32, 8).toString('base64'), tunnelAddress: '10.66.0.3/32', status: 'ACTIVE'},
    {id: 'a3', publicKey: Buffer.alloc(32, 9).toString('base64'), tunnelAddress: '10.66.0.4/32', status: 'ACTIVE'},
    {id: 'a4', publicKey: Buffer.alloc(32, 10).toString('base64'), tunnelAddress: '10.66.0.5/32', status: 'PENDING'},
  ];
  const actual = [
    {publicKey: PUB, allowedIps: ['10.66.0.2/32']},
    // a2 missing entirely; a3 present with the wrong allowed IP
    {publicKey: Buffer.alloc(32, 9).toString('base64'), allowedIps: ['10.66.0.99/32']},
  ];
  const plan = planReconciliation({desired, revoking: [], revoked: [], actual});
  assert.deepEqual(plan.promote, ['a1']);
  assert.deepEqual(plan.reprovision.sort(), ['a2', 'a3']);
  assert.deepEqual(plan.unknownPeers, []);
});

test('reconciliation: revoking/revoked present peers are repaired; unknown peers reported not deleted', () => {
  const pubR = Buffer.alloc(32, 11).toString('base64');
  const pubRevoked = Buffer.alloc(32, 12).toString('base64');
  const pubUnknown = Buffer.alloc(32, 13).toString('base64');
  const plan = planReconciliation({
    desired: [],
    revoking: [{id: 'r1', publicKey: pubR, tunnelAddress: '10.66.0.6/32', status: 'REVOKING'}],
    revoked: [{id: 'r2', publicKey: pubRevoked, tunnelAddress: '10.66.0.7/32', status: 'REVOKED'}],
    actual: [
      {publicKey: pubR, allowedIps: ['10.66.0.6/32']},
      {publicKey: pubRevoked, allowedIps: ['10.66.0.7/32']},
      {publicKey: pubUnknown, allowedIps: ['10.66.0.50/32']},
    ],
  });
  assert.deepEqual(plan.ensureRevoke.sort(), ['r1', 'r2']);
  assert.deepEqual(plan.unknownPeers, [pubUnknown]);
});

test('timeout decisions: fresh dispatch untouched, stale requeues, exhausted fails safely', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const opts = {dispatchTimeoutMs: 60000, maxAttempts: 5};
  const base = {status: 'DISPATCHED', type: 'PROVISION_PEER', attempts: 1, dispatched_at: new Date(now - 1000).toISOString(), expires_at: null, assignmentStatus: 'PROVISIONING'};
  assert.equal(decideTimeoutAction(base, now, opts), null);
  const stale = {...base, dispatched_at: new Date(now - 61000).toISOString()};
  assert.deepEqual(decideTimeoutAction(stale, now, opts), {action: 'REQUEUE', assignmentNextStatus: 'PENDING'});
  const exhausted = {...stale, attempts: 5};
  assert.deepEqual(decideTimeoutAction(exhausted, now, opts), {action: 'FAIL', assignmentNextStatus: 'FAILED'});
  // Revoke exhaustion must never become REVOKED without confirmation.
  const revokeExhausted = {...exhausted, type: 'REVOKE_PEER', assignmentStatus: 'REVOKING'};
  assert.deepEqual(decideTimeoutAction(revokeExhausted, now, opts), {action: 'FAIL', assignmentNextStatus: 'REVOKING'});
  // Provision ack timeout while a revocation is in flight stays REVOKING.
  const provRevoking = {...exhausted, assignmentStatus: 'REVOKING'};
  assert.deepEqual(decideTimeoutAction(provRevoking, now, opts), {action: 'FAIL', assignmentNextStatus: 'REVOKING'});
});

test('timeout decisions: expired queued provision fails its PENDING assignment', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const opts = {dispatchTimeoutMs: 60000, maxAttempts: 5};
  const expired = {
    status: 'PENDING', type: 'PROVISION_PEER', attempts: 0, dispatched_at: null,
    expires_at: new Date(now - 1000).toISOString(), assignmentStatus: 'PENDING',
  };
  assert.deepEqual(decideTimeoutAction(expired, now, opts), {action: 'EXPIRE', assignmentNextStatus: 'FAILED'});
  const notYet = {...expired, expires_at: new Date(now + 60000).toISOString()};
  assert.equal(decideTimeoutAction(notYet, now, opts), null);
});

test('gateway eligibility requires a fresh heartbeat and a WireGuard key', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  const base = {wgPublicKey: PUB, lastAgentSeenAt: new Date(now.getTime() - 60000)};
  assert.equal(isGatewayAgentEligible(base, now), true);
  assert.equal(isGatewayAgentEligible({...base, lastAgentSeenAt: new Date(now.getTime() - 121000)}, now), false);
  assert.equal(isGatewayAgentEligible({...base, lastAgentSeenAt: null}, now), false);
  assert.equal(isGatewayAgentEligible({...base, wgPublicKey: null}, now), false);
  assert.equal(isGatewayAgentEligible(null, now), false);
});

test('waitForAssignmentActive returns on ACTIVE and reports timeout honestly', async () => {
  let calls = 0;
  const pool = {
    async query() {
      calls++;
      const status = calls < 3 ? 'PROVISIONING' : 'ACTIVE';
      return [[{id: 'a1', status}], []];
    },
  };
  const active = await waitForAssignmentActive('a1', {timeoutMs: 5000, pollMs: 1, poolOverride: pool});
  assert.equal(active.status, 'ACTIVE');

  const stuckPool = {async query() { return [[{id: 'a1', status: 'PROVISIONING'}], []]; }};
  const timedOut = await waitForAssignmentActive('a1', {timeoutMs: 10, pollMs: 1, poolOverride: stuckPool});
  assert.equal(timedOut.timeout, true);
  assert.equal(timedOut.status, 'PROVISIONING');
});
