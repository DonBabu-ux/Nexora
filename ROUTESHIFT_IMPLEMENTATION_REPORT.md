# RouteShift — Implementation Report (Stage 2)

Date: 2026-12-13. Model: hybrid gateway model, managed-first (decided earlier;
see `ROUTESHIFT_ARCHITECTURE.md`). Status: implemented in code + unit-tested
with mocked gateways; hardware validation outstanding (M3.8 gates unchanged).

## Delivered

| Capability | Files |
|---|---|
| Ownership-aware selection (single predicate: visibility + verified + freshness + ownership) | `backend/src/services/servers.service.js`, used by list/recommended/connect/assign |
| Measured scoring (`scoreBreakdown`, deterministic; capacity, pool headroom, fresh latency/loss, heartbeat age) | `backend/src/services/routingScore.service.js` |
| Endpoint hardening | `GET /servers/recommended` now agent-eligible; `/servers/assign` validates existence/visibility/eligibility |
| Private gateways (Phase 4) | Migration `0010`; `gatewayOwnership.service.js` + routes (`/api/v1/gateways/private`, enrolment rotate/suspend/revoke, owner credential rotation); agent enrolment bootstrap (`gateway-agent/src/enrolment.js`, HTTPS-only exchange, 0600 persistence); sync-completed verification marking |
| ISP exits (Phase 5) | Migration `0011`; inventory + agent heartbeat reporting (`gatewayExits.service.js`); connect-time `exitId` validation + provisioning payload annotation. Per-exit host NAT remains operator/host work — not claimed as proven. |
| Multi-hop (Phase 6) | Migration `0012`; gateway roles + link identity columns; link establishment via existing agent ops with ack tracking (`gatewayLinks.service.js`); fail-closed connect (`MULTIHOP_LINK_NOT_READY`), route assignment records. Link interfaces must be operator-preprovisioned; off by default. |
| Make-before-break switching | Connect allows a parallel assignment on the new gateway; GeoShift provisions+confirms first, then revokes old peers (`queueRevocationsForDevice(..., {exceptAssignmentId})`). |
| UI | Network screen: ownership-labelled catalogue, explicit gateway selection, private-gateway registration/management; Home shows selected gateway from real status. |

## Explicitly not claimed

- No physical multi-hop or ISP-exit traffic proof; no latency numbers beyond
  stored samples; private gateways unreachable until a real user-controlled
  gateway completes enrolment on hardware. GeoShift still has a client-side
  tunnel rebuild gap when applying the new config (native handles the swap;
  packet-level proof requires device capture).

## Tests

Backend 26/26 (incl. new scoring/predicate/enrolment-signature suites),
gateway-agent 16/16 (incl. enrolment persistence + link envelope tests),
frontend Jest 8/8, typecheck clean, production bundle + Kotlin compile green.
