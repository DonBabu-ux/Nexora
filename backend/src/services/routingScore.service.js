/**
 * RouteShift Phase 7 scoring (pure functions — unit-tested without a DB).
 *
 * Every component derives from stored measurements passed in by the caller:
 * static capacity score, live pool occupancy, latest health sample
 * (latency/loss/status + age), and heartbeat age. Missing samples score
 * neutrally with low confidence; nothing is invented. The result carries a
 * full breakdown so the client can explain the choice.
 */

const clamp = (v, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

export function poolSizeFromPrefix(prefix) {
  if (!Number.isInteger(prefix) || prefix < 16 || prefix > 30) return null;
  // Exclude network, broadcast, and the gateway's own .1 host address.
  return Math.pow(2, 32 - prefix) - 3;
}

export function scoreCandidate(candidate, measurement = {}, {now = Date.now()} = {}) {
  const components = [];

  const capacity = clamp(Number(candidate.capacityScore ?? 100));
  components.push({name: 'capacity', score: capacity, weight: 0.2, value: candidate.capacityScore ?? null});

  const poolSize = measurement.poolSize ?? poolSizeFromPrefix(candidate.addressPoolPrefix);
  const activePeers = Number(measurement.activePeers ?? 0);
  if (poolSize && poolSize > 0) {
    const headroom = clamp((1 - activePeers / poolSize) * 100);
    components.push({name: 'poolHeadroom', score: headroom, weight: 0.2, value: {activePeers, poolSize}});
  }

  const sampleAgeSec = measurement.healthRecordedAt
    ? Math.max(0, (now - new Date(measurement.healthRecordedAt).getTime()) / 1000)
    : null;
  const fresh = sampleAgeSec !== null && sampleAgeSec <= 15 * 60;

  if (fresh && measurement.latencyMs !== null && measurement.latencyMs !== undefined) {
    components.push({
      name: 'latency',
      score: clamp(100 - Number(measurement.latencyMs) / 3),
      weight: 0.25,
      value: {latencyMs: Number(measurement.latencyMs), sampleAgeSec: Math.round(sampleAgeSec)},
    });
  }
  if (fresh && measurement.packetLossPct !== null && measurement.packetLossPct !== undefined) {
    components.push({
      name: 'packetLoss',
      score: clamp(100 - Number(measurement.packetLossPct) * 10),
      weight: 0.15,
      value: {packetLossPct: Number(measurement.packetLossPct), sampleAgeSec: Math.round(sampleAgeSec)},
    });
  }
  if (fresh && measurement.healthStatus) {
    const statusScore = measurement.healthStatus === 'healthy' ? 100 : measurement.healthStatus === 'degraded' ? 50 : 0;
    components.push({name: 'healthStatus', score: statusScore, weight: 0.1, value: measurement.healthStatus});
  }

  const heartbeatAgeSec = measurement.heartbeatAgeSec !== null && measurement.heartbeatAgeSec !== undefined
    ? Number(measurement.heartbeatAgeSec)
    : (candidate.lastAgentSeenAt ? Math.max(0, (now - new Date(candidate.lastAgentSeenAt).getTime()) / 1000) : null);
  if (heartbeatAgeSec !== null && Number.isFinite(heartbeatAgeSec)) {
    components.push({
      name: 'heartbeatFreshness',
      score: clamp(100 - (heartbeatAgeSec / 120) * 100),
      weight: 0.1,
      value: {heartbeatAgeSec: Math.round(heartbeatAgeSec)},
    });
  }

  const weightSum = components.reduce((s, c) => s + c.weight, 0) || 1;
  const total = components.reduce((s, c) => s + c.score * c.weight, 0) / weightSum;
  return {
    score: Math.round(total * 100) / 100,
    breakdown: Object.fromEntries(components.map((c) => [c.name, {score: Math.round(c.score * 100) / 100, weight: c.weight, value: c.value}])),
    measured: components.length > 1,
  };
}

/**
 * Sort candidates best-first with a deterministic tie-break (id order),
 * attaching `routingScore` + `scoreBreakdown` to shallow copies.
 */
export function rankCandidates(candidates, measurementsById = {}, opts = {}) {
  const ranked = candidates.map((c) => {
    const {score, breakdown, measured} = scoreCandidate(c, measurementsById[c.id] || {}, opts);
    return {...c, routingScore: score, scoreBreakdown: breakdown, scoreMeasured: measured};
  });
  ranked.sort((a, b) => (b.routingScore - a.routingScore) || String(a.id).localeCompare(String(b.id)));
  return ranked;
}
