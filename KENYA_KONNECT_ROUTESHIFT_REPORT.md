# Kenya Konnect — RouteShift Report (Batch 3)

Date: 2026-12-13. RouteShift = selection/routing layer (not a new tunnel).

## Routing modes — implemented vs. not

| Mode | Status |
|---|---|
| Location routing (manual country/gateway) | **Implemented**: explicit `gatewayId`/region through GeoShift + connect, validated server-side. |
| Everyday (policy pick) | **Implemented**: mode capacity thresholds + measured scoring; no agent → descriptive failure, never a fake pick. |
| Smart routing (best measured) | **Implemented in code**: `routingScore.service.js` ranks by capacity, pool headroom, fresh latency/loss samples, heartbeat age, with explainable breakdowns. Agent RTT samples now flow via heartbeat `latencyMs` (labelled agent↔control-plane, not client latency). |
| Private routing | **Implemented in code**: owner-only verified private gateways selectable by their owner (Batch 3 prior stage). Hardware enrolment still pending. |
| Adaptive automatic switching | **Partial**: make-before-break GeoShift exists; fully automatic background switching is intentionally not enabled (user-initiated + auditable only). |
| ISP-exit-aware selection | **Implemented in code**: `exitId` validated per gateway on connect; exit inventory reported by agents. Per-exit host NAT needs gateway hardware proof. |
| Multi-hop | **Implemented in code, off by default**: roles, link establishment via agent ops with dual ack, fail-closed `MULTIHOP_LINK_NOT_READY`, route records. Operator-preprovisioned link interfaces required; physically unproven. |

## Failover behaviour

Selection requires fresh heartbeat + verified registration; stale/degraded
samples decay out of scoring and eligibility. GeoShift failure retains the
old peer. Multi-hop link loss is designed fail-closed (no entry-side
cleartext egress) — **design intent, not hardware evidence**.

## Measurements honesty

Server health comes from signed agent heartbeats (CPU/mem/peer count/RTT)
and operator health posts; latency shown in UI comes only from stored
samples with timestamps. The retired `RAND()` tie-break is replaced by
deterministic scoring. No browsing/destination metadata is collected for
routing; samples are aggregates with timestamps only.
