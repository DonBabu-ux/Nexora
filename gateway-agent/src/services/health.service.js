import os from 'node:os';

export async function collectHeartbeat(driver, {agentVersion, wgInterface, latencyMs = null, exits = [], reportedWgPublicKey = null}) {
  let interfaceUp = false;
  let peerCount = 0;
  try {
    interfaceUp = await driver.interfaceUp();
  } catch {
    interfaceUp = false;
  }
  if (interfaceUp) {
    try {
      peerCount = (await driver.listPeers()).length;
    } catch {
      peerCount = 0;
    }
  }
  const cpus = os.cpus().length || 1;
  const cpuPct = Math.min(100, Math.max(0, (os.loadavg()[0] / cpus) * 100));
  const totalMem = os.totalmem();
  const memPct = totalMem > 0 ? Math.min(100, Math.max(0, (1 - os.freemem() / totalMem) * 100)) : 0;
  const metrics = {
    cpuPct: Math.round(cpuPct * 100) / 100,
    memPct: Math.round(memPct * 100) / 100,
  };
  // Agent→control-plane round-trip sample (labelled latencyMs in the schema;
  // it is NOT client-to-gateway latency and is never presented as such).
  if (Number.isFinite(latencyMs) && latencyMs >= 0) metrics.latencyMs = Math.round(latencyMs);
  return {
    agentVersion,
    wgInterface,
    interfaceUp,
    peerCount,
    metrics,
    ...(Array.isArray(exits) && exits.length ? {exits} : {}),
    ...(reportedWgPublicKey ? {reportedWgPublicKey} : {}),
  };
}
