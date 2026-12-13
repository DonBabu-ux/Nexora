# Kenya Konnect — M2/M3 Compatibility Report (Stage 2)

Date: 2026-12-13. Verdict: **preserved**. Stage 1 UI/auth work and Stage 2
RouteShift work were additive; no M2/M3 mechanism was removed, bypassed, or
weakened. Technical identifiers frozen in earlier stages remain frozen.

## Preserved mechanisms (with evidence)

| Mechanism | Where | Stage 1/2 impact |
|---|---|---|
| User-bound single-use registration nonces (DB store, memory fallback) | `devices.service.js`, migration `0009` | Unchanged |
| Ed25519 proof-of-possession over `nexora.device.register.v1:<userId>:<nonce>` | `devices.service.js`, `encoding.ts` | Unchanged (context string intentionally not renamed) |
| WireGuard public-key ownership + one-active-account + revoked-key tombstones | `devices.service.js` | Unchanged |
| Device revocation → session revocation + queued peer removal | `devices.service.js`, `gatewayProvisioning.service.js` | Extended with `exceptAssignmentId` for make-before-break; default behaviour identical |
| Gateway-agent HMAC-SHA256 (hash-derived key), ±300 s window, DB nonce replay store | `gatewaySigning.js`, `gatewayAgentAuth.js` | Unchanged; headers/contract v1 unchanged |
| Strict agent schemas (private-key fields rejected), fixed-argv `wg` execution, scoped sudo option | `gateway.validator.js`, agent drivers | Extended with optional `exitId/purpose/linkId`; unknown/private fields still rejected |
| Durable provisioning queue, ack/sync reconciliation, unknown peers never auto-deleted | `gatewayProvisioning/sync.service.js` | Reused for private gateways, exits reporting, link ops |
| Fail-closed connect (config only after ACTIVE; descriptive 502/503s) | `connections.service.js` | Preserved for single-hop, exits, and multi-hop entry provisioning |
| MySQL migrations additive-only (`0001`–`0009` untouched) | `backend/migrations/` | New: `0010` ownership, `0011` exits, `0012` links, `0013` display_name — all additive |

## Test evidence

- Backend: **26/26** (M2 PoP ×4-ish, gateway contract, RouteShift scoring/predicate/enrolment).
- Gateway agent: **16/16** (signing vector, envelope matrix incl. new link/exit fields, enrolment persistence, sudo argv).
- Frontend: typecheck clean, Jest **8/8**, production bundle clean.
- Kotlin: `:app:compileDebugKotlin` BUILD SUCCESSFUL locally.
- CI (prior push, pre-Stage-1/2 UI work): backend + agent jobs green, APK
  built/verified/published. Stage 1/2 changes are **not yet pushed** (per
  Stage 1/2 instructions) — CI re-verification is pending a push decision.

## Compatibility notes / risks carried forward

- `GET /servers/recommended` behaviour changed (now agent-eligible + scored):
  stricter than before — clients that relied on stale recommendations will now
  correctly get `null`/fail-closed instead of an unprovisionable gateway.
- GeoShift semantics changed from revoke-first to make-before-break: on
  failure the old peer stays up (safer), success path identical (new config
  only after ACTIVE).
- Pre-0010 DBs: ownership fields default managed/verified in code; selection
  and inventory keep working before migration, enrolment/private endpoints
  require `0010`+ applied.
- The bundled test-only signing keystore remains a release-integrity risk
  (public key) — rotate before real distribution; it also determines the
  SHA-1 that any future Google OAuth client must register.
