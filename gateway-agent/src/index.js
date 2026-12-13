import {pathToFileURL} from 'node:url';
import {loadConfig} from './config.js';
import {ControlPlaneClient} from './controlPlane.js';
import {createWireGuardDriver} from './services/wireguard.service.js';
import {PeerService} from './services/peer.service.js';
import {collectSyncReport} from './services/sync.service.js';
import {collectHeartbeat} from './services/health.service.js';
import {loadOrCreateEnrolmentKey, buildEnrolmentPayload, persistGatewaySecret} from './enrolment.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(message, extra = {}) {
  // Never log secrets, signatures, or peer payloads.
  console.log(`[gateway-agent] ${message}`, Object.keys(extra).length ? JSON.stringify(extra) : '');
}

/**
 * Long-running agent loops:
 *  - register on boot, then report heartbeat / sync periodically
 *  - poll for queued operations, apply idempotently, ack every result
 * All control-plane traffic is outbound and signed. If an ack cannot be
 * delivered, the operation times out server-side and is re-queued; applying
 * it again is safe because both driver operations are idempotent.
 */
export async function runAgent({config, client, driver, peerService, signal = {stopped: false}, logger = log}) {
  const registerPayload = {
    agentVersion: config.agentVersion,
    wgInterface: config.wgInterface,
  };
  // Register with retry (control plane may still be starting / migrating).
  for (;;) {
    if (signal.stopped) return;
    try {
      const res = await client.register(registerPayload);
      logger('registered', {gatewayId: res.gatewayId, wgInterface: res.wgInterface});
      break;
    } catch (e) {
      logger(`register failed (${e.code || e.message}); retrying in 5s`);
      await sleep(5000);
    }
  }

  const heartbeatLoop = (async () => {
    while (!signal.stopped) {
      try {
        const reportedWgPublicKey = driver.getPublicKey ? await driver.getPublicKey().catch(() => null) : null;
        const hb = await collectHeartbeat(driver, {
          agentVersion: config.agentVersion,
          wgInterface: config.wgInterface,
          latencyMs: client.lastRoundTripMs,
          exits: config.exits || [],
          reportedWgPublicKey,
        });
        await client.heartbeat(hb);
      } catch (e) {
        logger(`heartbeat failed: ${e.code || e.message}`);
      }
      await sleep(config.heartbeatIntervalMs);
    }
  })();

  const syncLoop = (async () => {
    while (!signal.stopped) {
      try {
        const report = await collectSyncReport(driver, config.wgInterface);
        const res = await client.sync(report);
        logger('sync reported', {peers: report.peers.length, repairsQueued: res.repairsQueued, unknownPeers: res.unknownPeers});
      } catch (e) {
        logger(`sync failed: ${e.code || e.message}`);
      }
      await sleep(config.syncIntervalMs);
    }
  })();

  const pollLoop = (async () => {
    while (!signal.stopped) {
      let operation = null;
      try {
        const res = await client.pullNextOperation();
        operation = res.operation || null;
      } catch (e) {
        logger(`operation poll failed: ${e.code || e.message}`);
        await sleep(config.pollIntervalMs);
        continue;
      }
      if (!operation) {
        await sleep(config.pollIntervalMs);
        continue;
      }
      const ack = await peerService.applyOperation(operation);
      logger('operation applied', {operationId: operation.operationId, type: operation.type, result: ack.result, ...(ack.errorCode ? {errorCode: ack.errorCode} : {})});
      try {
        await client.ackOperation(operation.operationId, ack);
      } catch (e) {
        logger(`ack delivery failed for ${operation.operationId}: ${e.code || e.message} (server will requeue after timeout; re-apply is idempotent)`);
      }
    }
  })();

  await Promise.allSettled([heartbeatLoop, syncLoop, pollLoop]);
}

export function buildRuntime(config) {
  const driver = createWireGuardDriver({mockWg: config.mockWg, wgInterface: config.wgInterface, useSudo: config.wgUseSudo});
  const client = new ControlPlaneClient({
    baseUrl: config.controlPlaneUrl,
    gatewayId: config.gatewayId,
    secret: config.gatewaySecret,
    timeoutMs: config.requestTimeoutMs,
  });
  const peerService = new PeerService({driver, gatewayId: config.gatewayId, wgInterface: config.wgInterface, linkInterface: config.linkInterface || null});
  return {driver, client, peerService};
}

/**
 * First-boot enrolment (RouteShift Phase 4): exchange the one-time
 * ENROLLMENT_SECRET for the long-lived gateway credential, persist it to
 * the env file (0600), and continue with the normal signed loops.
 */
export async function bootstrapEnrolmentIfNeeded(config, {driverFactory = createWireGuardDriver, clientFactory = ControlPlaneClient, logger = log} = {}) {
  if (!config.bootstrap) return config;
  const driver = driverFactory({mockWg: config.mockWg, wgInterface: config.wgInterface, useSudo: config.wgUseSudo});
  const reportedWgPublicKey = driver.getPublicKey ? await driver.getPublicKey() : null;
  if (!reportedWgPublicKey) throw new Error('enrolment requires the gateway WireGuard public key (wg show public-key)');
  const keyPair = loadOrCreateEnrolmentKey(config.enrollmentKeyFile);
  const payload = buildEnrolmentPayload({
    gatewayId: config.gatewayId,
    enrollmentSecret: config.enrollmentSecret,
    keyPair,
    reportedWgPublicKey,
    agentVersion: config.agentVersion,
    wgInterface: config.wgInterface,
    addressPoolCidr: config.addressPoolCidr,
  });
  const client = new clientFactory({
    baseUrl: config.controlPlaneUrl,
    gatewayId: config.gatewayId,
    secret: '',
    timeoutMs: config.requestTimeoutMs,
  });
  const res = await client.enrol(payload);
  if (!res.secret) throw new Error('enrolment response did not include a credential secret');
  persistGatewaySecret(config.envFilePath, res.secret);
  logger('enrolled', {gatewayId: config.gatewayId});
  return {...config, gatewaySecret: res.secret, enrollmentSecret: '', bootstrap: false};
}

async function main() {
  let config = loadConfig();
  config = await bootstrapEnrolmentIfNeeded(config);
  const runtime = buildRuntime(config);
  const signal = {stopped: false};
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      log(`received ${sig}, shutting down`);
      signal.stopped = true;
    });
  }
  log('starting', {gatewayId: config.gatewayId, wgInterface: config.wgInterface, mockWg: config.mockWg});
  await runAgent({config, ...runtime, signal});
  log('stopped');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((e) => {
    console.error('[gateway-agent] fatal:', e.message);
    process.exitCode = 1;
  });
}
