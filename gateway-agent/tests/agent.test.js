// Gateway-agent unit tests: signing contract, envelope validation,
// mocked WireGuard operations, and real-driver process invocation shape.
// Run: npm test   (in gateway-agent/)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {signGatewayRequest, canonicalGatewayRequest, sha256Hex} from '../src/signing.js';
import {MockWireGuard, SystemWireGuard} from '../src/services/wireguard.service.js';
import {PeerService, validateOperationEnvelope} from '../src/services/peer.service.js';
import {collectSyncReport} from '../src/services/sync.service.js';
import {collectHeartbeat} from '../src/services/health.service.js';
import {ControlPlaneClient} from '../src/controlPlane.js';

const PUB1 = Buffer.alloc(32, 1).toString('base64');
const PUB2 = Buffer.alloc(32, 2).toString('base64');
const GATEWAY = '01GATEWAY0000000000000000';
const IFACE = 'wg0';

function envelope(overrides = {}) {
  return {
    operationId: '01OP000000000000000000001',
    type: 'PROVISION_PEER',
    contractVersion: '1',
    gatewayId: GATEWAY,
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 600000).toISOString(),
    payload: {publicKey: PUB1, tunnelAddress: '10.66.0.2/32', wgInterface: IFACE},
    ...overrides,
  };
}

test('signing matches the fixed contract-v1 test vector computed independently', () => {
  const secret = 'test-gateway-secret-at-least-32-chars-long!!';
  const req = {
    method: 'POST',
    path: '/api/v1/gateway-agent/v1/operations/01OP000000000000000000001/ack',
    timestamp: '1767225600',
    nonce: 'fixed-nonce-value-123456',
    body: '{"result":"SUCCEEDED"}',
  };
  const expectedCanonical = [
    'POST',
    '/api/v1/gateway-agent/v1/operations/01OP000000000000000000001/ack',
    '1767225600',
    'fixed-nonce-value-123456',
    crypto.createHash('sha256').update('{"result":"SUCCEEDED"}', 'utf8').digest('hex'),
  ].join('\n');
  assert.equal(canonicalGatewayRequest(req), expectedCanonical);
  const expectedKey = crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
  const expectedSig = crypto.createHmac('sha256', expectedKey).update(expectedCanonical, 'utf8').digest('hex');
  assert.equal(signGatewayRequest(secret, req), expectedSig);
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('mock driver: provision is idempotent and sync reflects actual state', async () => {
  const driver = new MockWireGuard();
  const svc = new PeerService({driver, gatewayId: GATEWAY, wgInterface: IFACE});
  assert.equal((await svc.applyOperation(envelope())).result, 'SUCCEEDED');
  // Duplicate provision of the same operation (e.g. ack was lost) converges.
  assert.equal((await svc.applyOperation(envelope())).result, 'SUCCEEDED');
  const report = await collectSyncReport(driver, IFACE);
  assert.deepEqual(report, {wgInterface: IFACE, peers: [{publicKey: PUB1, allowedIps: ['10.66.0.2/32']}]});
});

test('mock driver: revoke removes the peer and revoking again still succeeds', async () => {
  const driver = new MockWireGuard();
  const svc = new PeerService({driver, gatewayId: GATEWAY, wgInterface: IFACE});
  await svc.applyOperation(envelope());
  const revokeOp = envelope({operationId: '01OP000000000000000000002', type: 'REVOKE_PEER'});
  assert.equal((await svc.applyOperation(revokeOp)).result, 'SUCCEEDED');
  assert.deepEqual((await collectSyncReport(driver, IFACE)).peers, []);
  // Idempotent revocation: peer already missing is still a success.
  assert.equal((await svc.applyOperation(revokeOp)).result, 'SUCCEEDED');
});

test('envelope validation rejects foreign, expired, and malformed operations', () => {
  const opts = {gatewayId: GATEWAY, wgInterface: IFACE};
  assert.throws(() => validateOperationEnvelope(envelope({gatewayId: '01OTHER000000000000000000'}), opts), /different gateway/);
  assert.throws(() => validateOperationEnvelope(envelope({expiresAt: new Date(Date.now() - 1000).toISOString()}), opts), /expired/);
  assert.throws(() => validateOperationEnvelope(envelope({contractVersion: '2'}), opts), /contract version/);
  assert.throws(() => validateOperationEnvelope(envelope({type: 'RUN_COMMAND'}), opts), /Unsupported operation type/);
  const badPub = envelope(); badPub.payload = {...badPub.payload, publicKey: 'not-a-key'};
  assert.throws(() => validateOperationEnvelope(badPub, opts), /publicKey/);
  const badAddr = envelope(); badAddr.payload = {...badAddr.payload, tunnelAddress: '10.66.0.0/24'};
  assert.throws(() => validateOperationEnvelope(badAddr, opts), /\/32/);
  const badIface = envelope(); badIface.payload = {...badIface.payload, wgInterface: 'wg1'};
  assert.throws(() => validateOperationEnvelope(badIface, opts), /interface/);
});

test('envelope validation rejects private-key and any unexpected payload fields', () => {
  const opts = {gatewayId: GATEWAY, wgInterface: IFACE};
  for (const field of ['privateKey', 'PrivateKey', 'presharedKey', 'command', 'allowedIps']) {
    const op = envelope();
    op.payload = {...op.payload, [field]: 'x'};
    assert.throws(() => validateOperationEnvelope(op, opts), /Forbidden payload field/, field);
  }
});

test('driver failure becomes a FAILED ack result, not a thrown loop crash', async () => {
  const failingDriver = {
    async provision() { throw new Error('wg: permission denied'); },
    async revoke() { throw new Error('wg: permission denied'); },
    async listPeers() { return []; },
    async interfaceUp() { return false; },
  };
  const svc = new PeerService({driver: failingDriver, gatewayId: GATEWAY, wgInterface: IFACE});
  const res = await svc.applyOperation(envelope());
  assert.equal(res.result, 'FAILED');
  assert.match(res.errorMessage, /permission denied/);
});

test('system driver invokes wg with fixed argv (no shell) and parses dump output', async () => {
  const calls = [];
  const run = async (cmd, args) => {
    calls.push({cmd, args});
    if (args[0] === 'show' && args[2] === 'dump') {
      return {stdout: `wg0\tprivate\t51820\toff\n${PUB1}\t(none)\t1.2.3.4:51820\t10.66.0.2/32\t1767225600\t100\t200\toff\n${PUB2}\t(none)\toff\t(none)\toff\t0\t0\toff\n`};
    }
    return {stdout: ''};
  };
  const driver = new SystemWireGuard({wgInterface: IFACE, run});
  await driver.provision({publicKey: PUB1, tunnelAddress: '10.66.0.2/32'});
  await driver.revoke({publicKey: PUB1});
  assert.deepEqual(calls[0], {cmd: 'wg', args: ['set', 'wg0', 'peer', PUB1, 'allowed-ips', '10.66.0.2/32']});
  assert.deepEqual(calls[1], {cmd: 'wg', args: ['set', 'wg0', 'peer', PUB1, 'remove']});
  const peers = await driver.listPeers();
  assert.deepEqual(peers, [
    {publicKey: PUB1, allowedIps: ['10.66.0.2/32']},
    {publicKey: PUB2, allowedIps: []},
  ]);
});

test('system driver with useSudo prefixes fixed sudo argv (no shell)', async () => {
  const calls = [];
  const run = async (cmd, args) => { calls.push({cmd, args}); return {stdout: ''}; };
  const driver = new SystemWireGuard({wgInterface: IFACE, run, useSudo: true});
  await driver.provision({publicKey: PUB1, tunnelAddress: '10.66.0.2/32'});
  assert.deepEqual(calls[0], {cmd: 'sudo', args: ['-n', 'wg', 'set', 'wg0', 'peer', PUB1, 'allowed-ips', '10.66.0.2/32']});
  // Driver itself rejects malformed inputs even if a caller bypasses PeerService.
  await assert.rejects(() => driver.provision({publicKey: 'bad; rm -rf /', tunnelAddress: '10.66.0.2/32'}), /invalid WireGuard public key/);
  await assert.rejects(() => driver.provision({publicKey: PUB1, tunnelAddress: '10.66.0.2/32;id'}), /single IPv4 \/32/);
  assert.equal(calls.length, 1, 'invalid inputs must never reach process invocation');
});

test('heartbeat reports interface state and local metrics honestly', async () => {
  const driver = new MockWireGuard();
  const hb = await collectHeartbeat(driver, {agentVersion: '1.0.0', wgInterface: IFACE});
  assert.equal(hb.interfaceUp, true);
  assert.equal(hb.peerCount, 0);
  assert.equal(typeof hb.metrics.cpuPct, 'number');
  assert.equal(typeof hb.metrics.memPct, 'number');
});

test('control-plane client signs the exact bytes it sends', async () => {
  let captured = null;
  const fetchImpl = async (url, init) => {
    captured = {url, init};
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({operation: null}),
    };
  };
  const client = new ControlPlaneClient({
    baseUrl: 'http://127.0.0.1:3000',
    gatewayId: GATEWAY,
    secret: 'test-gateway-secret-at-least-32-chars-long!!',
    fetchImpl,
    nowFn: () => 1767225600000,
    nonceFn: () => 'fixed-nonce-value-123456',
  });
  await client.ackOperation('01OP000000000000000000001', {result: 'SUCCEEDED'});
  const expectedSig = signGatewayRequest('test-gateway-secret-at-least-32-chars-long!!', {
    method: 'POST',
    path: '/api/v1/gateway-agent/v1/operations/01OP000000000000000000001/ack',
    timestamp: '1767225600',
    nonce: 'fixed-nonce-value-123456',
    body: captured.init.body,
  });
  assert.equal(captured.init.headers['x-nexora-signature'], expectedSig);
  assert.equal(captured.init.headers['x-nexora-gateway-id'], GATEWAY);
});
