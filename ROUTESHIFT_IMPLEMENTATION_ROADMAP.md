# ROUTESHIFT — IMPLEMENTATION ROADMAP

> **Model:** Hybrid gateway model, managed-first.
> **Status:** plan. Phases 1–2 are product/architecture decisions; Phase 3
> single-hop managed routing is partially implemented but **not physically
> validated**; Phases 4–7 are designed, not built.
> **Authority:** `KENYA_KONNECT_PRODUCT_BRIEF.md`, `ROUTESHIFT_ARCHITECTURE.md`,
> `ROUTESHIFT_GATEWAY_OWNERSHIP.md`, `ROUTESHIFT_SECURITY_REQUIREMENTS.md`,
> `PROJECT_BRIEF.md` (engineering rules).

Ordering is fixed by product decision. Do not skip Phase 3's physical
validation gate to build multi-hop or private gateways on an unproven tunnel.

---

## Phase 0 — Baseline and honesty gates (current state)

| Item | State |
|---|---|
| M2 device identity | Implemented: user-bound single-use nonces, Ed25519 PoP (`nexora.device.register.v1:`), key-ownership checks, revocation + tombstones. |
| M3 provisioning | Implemented and unit-tested with mocked WireGuard: durable queue, signed pull/ack, reconciliation, fail-closed connect. Backend tests 17/17; gateway-agent tests in `gateway-agent/`. |
| Managed selection today | `GET /api/v1/servers`, `/recommended`, `POST /servers/assign`; connect path selects agent-eligible gateway (active + WG key + active credential + fresh heartbeat). Capacity score + `RAND()` tie-break only. |
| GeoShift | Implemented: revoke old peer (confirmed) → provision target country → config only after ACTIVE. |
| Physical validation | **Outstanding** — M3.8 NO-GO for operations until B-1 VPS gateway, B-2 physical Android, B-3 deployed control-plane URL clear. |
| Deployed backend | The currently configured public host returns Render “Service Suspended” 503 (measured 2026-12-13; see `KENYA_KONNECT_AUTH_WELCOME_REPORT.md` §2). A reachable control plane is a Phase 3 prerequisite. |

Exit criteria to leave Phase 0: a reachable staging control plane (MySQL 8.0,
migrations applied) and a named physical test device + target gateway host.

## Phase 1 — Product rebranding (display only)

**Status: substantially done; see `KENYA_KONNECT_REBRANDING_REPORT.md`.**

- App/welcome/auth/Home/legal-title display names: Kenya Konnect.
- Current README/legal/deployment prose: brand updated; commands, paths, env
  vars, artifact names, and all technical identifiers preserved.
- Historical reports and `PROJECT_BRIEF.md`: preserved verbatim.
- No Android package, DB, protocol, credential, or host rename.

Remaining in Phase 1: substantive legal review of the legal documents;
dual-publish transition for release asset names (Stage B of the rebranding
report); optional banners on historical reports.

**Gate:** no technical-identifier change in this phase. Anything in
rebranding-report §7 Stages B–G needs separate approval.

## Phase 2 — RouteShift architecture decisions (this document set)

**Status: complete as design.**

Deliverables: `ROUTESHIFT_ARCHITECTURE.md` (system/entities/selection
contract), `ROUTESHIFT_GATEWAY_OWNERSHIP.md` (ownership, enrolment,
authorization), this roadmap, `ROUTESHIFT_SECURITY_REQUIREMENTS.md`.

Decisions recorded:

- Hybrid, managed-first; private gateways are `vpn_servers` rows, same agent,
  same provisioning lifecycle — no parallel data plane.
- Ownership discriminator columns + separate enrolment table (Phase 4 DDL below).
- Selection must be eligibility- and ownership-checked in one shared predicate;
  current `/recommended` and `/assign` gaps (§Phase 3 hardening) are preconditions.
- Every score/latency claim must come from stored measurements.
- Multi-hop and obfuscation are explicitly deferred behind validation/security gates.

**Gate:** product/engineering approval of the ownership API + Phase 4 DDL
before any migration is written to the tree as applied code.

## Phase 3 — Managed gateway routing: finish single-hop, physically proven

**Status: code largely present; deployment + physical validation outstanding. This is the critical path.**

Work items:

1. **Reachable control plane.** Deploy backend on MySQL 8.0, run
   `npm run migrate` (0001–0009), set production env
   (`NODE_ENV=production`, strong JWT secrets, DB credentials), point
   `CONFIG.API_BASE_URL` at the real HTTPS host, verify `/health` + `/ready`.
2. **One real KE gateway.** Follow `docs/KE_GATEWAY_RUNBOOK.md` exactly
   (inspect → packages → nftables default-drop → `wg0` with on-host key,
   zero persisted peers → Unbound with `log-queries: no` → register row →
   admin-issued credential → agent `MOCK_WG=false`, `WG_USE_SUDO=true`).
   No purchase/provisioning without operator authorization.
3. **Harden selection endpoints (code, before users):**
   - `/servers/recommended`: apply the same agent-eligibility predicate as
     connect (or restrict to operator/admin).
   - `/servers/assign` + `/release`: validate server existence/eligibility
     and caller visibility, or restrict to operator/admin; wire
     `gateway_assignments` consistently with the connect path or document it
     as operator-only bookkeeping.
   - `listGateways`: keep honest `agentOnline` reporting; selection paths
     must filter on freshness, not the label.
4. **Physical Android validation (runbook §8), recorded as an M3.8 addendum:**
   register device (PoP) → connect → CONNECTED only after handshake +
   `rxBytes>0` → exit IP == gateway public IP → DNS resolves via gateway →
   IPv6 behaviour explicitly recorded (blocked or NAT66 — never silently
   leaked) → disconnect → reconnect → revoke device → peer disappears →
   gateway restart + agent sync recovery → Wi-Fi↔mobile transition.
5. **GeoShift on hardware:** country switch shows the honest gap semantics
   (old peer revoked first; new config only after ACTIVE) with no traffic
   outside the tunnel at any point the device claims protection.

Exit criteria: all runbook §8 checks pass on a physical device against the
real gateway, evidence attached to `M3_8_GATEWAY_VALIDATION_REPORT.md`.
Until then every “connected” claim stays conditional.

## Phase 4 — Private gateway support

**Status: implemented in code and unit-tested (mocked gateways); real user-controlled-gateway hardware test still required.**

### 4.1 Migration `0010_routeShift_gateway_ownership.sql` (proposed, additive)

```sql
ALTER TABLE vpn_servers
  ADD COLUMN ownership_type ENUM('managed','private') NOT NULL DEFAULT 'managed',
  ADD COLUMN owner_user_id CHAR(26) NULL,
  ADD COLUMN visibility ENUM('public','owner_only') NOT NULL DEFAULT 'public',
  ADD COLUMN display_name VARCHAR(128) NULL,
  ADD COLUMN registration_status ENUM('pending_verification','verified','suspended','revoked')
    NOT NULL DEFAULT 'verified',
  ADD COLUMN verified_at TIMESTAMP NULL,
  ADD COLUMN suspended_at TIMESTAMP NULL,
  ADD COLUMN revoked_at TIMESTAMP NULL,
  ADD KEY idx_vpn_servers_owner_status (owner_user_id, registration_status),
  ADD KEY idx_vpn_servers_ownership_status (ownership_type, status),
  ADD CONSTRAINT fk_vpn_servers_owner FOREIGN KEY (owner_user_id)
    REFERENCES vpn_users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT chk_vpn_servers_ownership CHECK (
    (ownership_type = 'managed' AND owner_user_id IS NULL)
    OR (ownership_type = 'private' AND owner_user_id IS NOT NULL)
  );

CREATE TABLE IF NOT EXISTS gateway_enrollments (
  id CHAR(26) NOT NULL PRIMARY KEY,
  gateway_id CHAR(26) NOT NULL,
  owner_user_id CHAR(26) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  agent_public_key VARCHAR(128) NULL,
  status ENUM('pending','consumed','expired','revoked') NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMP NOT NULL,
  consumed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_gateway_enrollments_token_hash (token_hash),
  KEY idx_gateway_enrollments_gateway (gateway_id, status),
  CONSTRAINT fk_ge_gateway FOREIGN KEY (gateway_id) REFERENCES vpn_servers(id) ON DELETE CASCADE,
  CONSTRAINT fk_ge_owner FOREIGN KEY (owner_user_id) REFERENCES vpn_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

Existing rows default to `managed/verified`, so managed routing is unaffected.
The migration runner applies files in name order and records
`schema_migrations`; verify on MySQL 8.0 with a scratch database first.

### 4.2 Control plane

- Ownership-aware selectors: one `isGatewaySelectableForUser(server, user)`
  predicate used by list/recommended/connect/assign/GeoShift.
- Private-gateway CRUD + enrolment endpoints per ownership doc §8 (auth user:
  own only; 404 for others' private IDs; operator/admin oversight).
- Enrolment exchange endpoint (HTTPS-only, rate-limited, hashed token,
  signature + WG-public-key match, issues existing credential type).
- Credential rotation for owners; existing admin routes unchanged for managed.
- Suspend/revoke lifecycle incl. queueing `REVOKE_PEER` for that gateway's
  assignments and revoking credentials/enrolments; audit-log every transition.
- Inventory API returns `ownership`, `label`, `registrationStatus`,
  eligibility; `NetworkScreen` shows ownership-cleared labels and only
  verified+healthy choices. Guest mode: no calls (already enforced).

### 4.3 Agent (contract addendum, backwards-compatible)

- Enrolment client flow (bootstrap env → exchange → store issued credential 0600).
- Register/status may report observed WG public key + endpoint (new optional
  fields require a schema/contract-version decision: strict validators reject
  unknown keys today). Prefer `contractVersion: "2"` with dual-accept on the
  server; **never** break v1 agents.
- No new privileges: same scoped `wg set …` sudoers rule, no shell, no listener.

### 4.4 Tests and exit criteria

- Unit: ownership CHECK/service validation, enrolment expiry/single-use,
  WG-key mismatch rejection, visibility 404s, selection predicate matrix
  (managed/private × owner/other/operator × verified/suspended/revoked/stale).
- Integration (mocked WG): full enrol → verify → connect own device → revoke
  gateway → peers removed; other-user attempts denied at every layer.
- **Real user-controlled gateway test:** a throwaway VPS/home-lab host owned
  by a test account completing the whole journey on a physical phone,
  including credential rotation and deregistration. Record evidence; only
  then open private registration to users.

## Phase 5 — Independent ISP exits

**Status: implemented in code (inventory, agent reporting, selection); per-exit host NAT remains operator/host validation work.**

- Model: `gateway_exits (id, gateway_id, label, isp_name, country_code, city,
  public_ip, status, capacity_score, created_at, updated_at)`; a gateway's
  default exit is its current behaviour (no exit row needed for Phase 3/4).
- Agent reports actually-available exits (contract addendum); control plane
  stores them as health-adjacent inventory, never trusting self-reported
  capacity without sync confirmation.
- Data plane per exit: policy routing/NAT marks so peer traffic leaves via
  the chosen upstream; DNS follows the same exit. This is gateway-host work
  (nftables/routing rules per exit) — the control plane only selects.
- Selection/UI: prefer exit by geography/ISP only from stored exit rows;
  label exits honestly (“via <ISP> — location approximate”) and never claim
  ISP invisibility (the local ISP still sees VPN endpoint metadata).
- Exit criteria: two exits on one test gateway; public IP and DNS verified
  per exit; exit marked down → selection avoids it; rollback = drain exit row.

## Phase 6 — Multi-hop (optional; only after Phase 3 proof)

**Status: implemented in code (roles, link establishment via existing agent ops, ack tracking, entry-gateway provisioning); link interfaces are operator-preprovisioned and hardware proof is still required. Off by default.**

- Roles: `vpn_servers.role ENUM('entry','exit','both')` (additive) + eligibility rules.
- Entry↔exit link: WireGuard tunnel between gateways with keys generated
  **on each gateway**, authenticated agent-to-agent/control-plane-mediated
  establishment (no shared secrets in config files, no inbound SSH).
- Unify route state: extend `gateway_assignments` with peer-assignment links
  and reason/status, and make connect/GeoShift write it transactionally with
  provisioning — or replace it deliberately. Do not leave two sources of truth.
- Requirements: per-hop policies, hop-id + TTL loop protection, DNS only at
  exit, no cleartext leakage during link changes (phone tunnel to entry stays
  up), per-hop latency/failure reporting.
- Exit criteria: Phone → Entry → Exit → Internet on two physical gateways;
  kill entry/exit links and prove fail-closed behaviour; latency cost measured
  and shown in UI. Multi-hop stays **off by default** (cost + latency).

## Phase 7 — Intelligent routing

**Status: scoring implemented in code (`routingScore.service.js`, deterministic, explainable); richer device-observed measurements and hardware switch evidence remain.**

Prerequisite measurement work (no fabricated values):

- Agent heartbeat currently sends CPU/memory only; `latencyMs` is accepted by
  schema/DB but not collected. Add signed, timestamped samples: agent→control-plane
  RTT, peer handshake recency/counts from `wg show` (aggregates only — no
  destination/DNS history), pool occupancy (live non-terminal assignment count
  vs pool size) instead of trusting static `capacity_score` alone.
- Device-observed connect outcomes (handshake time, failure reason) recorded
  as connection-session aggregates with retention limits.

Then:

- Pure, unit-tested scoring function over stored samples: availability,
  latency (with sample age/confidence decay), loss proxy, stability (flap
  rate), capacity headroom, geography preference, exit availability, user
  ownership preference. Return `scoreBreakdown` to the client for explanation.
- Adaptive switching: evaluate make-before-break (provision replacement,
  confirm ACTIVE, switch client config, then revoke old). Current GeoShift
  revokes first and aborts honestly on timeout — keep that safety property
  while removing the gap only with hardware evidence.
- Audit every automatic switch with reason codes; user can pin a gateway.
- Transport obfuscation: **only** after a separate security review; not part
  of this phase's default scope.

Exit criteria: scoring exercised against recorded sample sets in tests;
switching proven on hardware with no cleartext window (packet capture at the
device/gateway during transitions); latency claims in UI trace to sample IDs.

---

## Cross-phase rules

- Additive MySQL migrations only; never edit applied migrations 0001–0009.
- No gateway private keys, client private keys, enrolment secrets, or agent
  secrets in logs, URLs, or DB (hashes only, shown once).
- Provisioning remains: queue → agent applies → ack/sync confirms → config.
  Timeouts stay descriptive (`PROVISIONING_TIMEOUT`, `GATEWAY_AGENT_UNAVAILABLE`,
  `GEOSHIFT_REVOKE_TIMEOUT`); no fake ACTIVE.
- Every phase ships tests with it (backend/agent unit + mocked integration;
  hardware evidence where the phase claims real-world behaviour).
- Rollback per phase: Phase 3 = drain gateway + revoke credential;
  Phase 4 = `registration_status='suspended'`/revoke (columns are additive and
  may remain unused); Phase 5 = drain exit rows; Phase 6 = disable multi-hop
  selection (single-hop path untouched); Phase 7 = pin-to-manual policy.
