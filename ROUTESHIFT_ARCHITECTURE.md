# ROUTESHIFT ARCHITECTURE

> **Capability:** RouteShift — intelligent traffic routing for Kenya Konnect.
> **Model:** HYBRID gateway model, managed-first.
> **Status:** architecture decision + implementation. Single-hop managed routing,
> private gateways, ISP exits, multi-hop link establishment, and
> measurement-based scoring are implemented in code and unit-tested with
> mocked gateways; **physical hardware validation is still outstanding**
> (see `M3_8_GATEWAY_VALIDATION_REPORT.md`). Link interfaces for multi-hop
> must be operator-preprovisioned on each gateway host.
> **Authority:** `KENYA_KONNECT_PRODUCT_BRIEF.md` (product),
> `PROJECT_BRIEF.md` (engineering/security rules).

---

## 1. Scope of RouteShift

RouteShift answers three questions for every session:

1. **Which gateway** should carry this device's tunnel?
2. **Who owns that gateway** (Kenya Konnect managed, or the user's own)?
3. **How does traffic leave it** (direct exit, selected upstream ISP exit,
   optional second hop)?

RouteShift is a *selection and routing* layer. It does **not** change the
tunnel protocol, does not terminate user traffic, and does not introduce a
new data-plane technology.

---

## 2. System view

```
┌──────────────────────────────────────────────────────────────────────┐
│ Android app (React Native + native Kotlin)                           │
│  UI: Home / Network (RouteShift) / Security / Profile                │
│  • picks a route (managed or private)                                │
│  • receives ONLY a WireGuard peer config for the chosen gateway      │
│  • keeps its private key in the Android Keystore (never leaves)      │
│  • reports the REAL native tunnel state (handshake + traffic)        │
└───────────────┬──────────────────────────────────────────────────────┘
                │ authenticated API (HTTPS) — control plane only
                ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Control plane (Node.js / Express / MySQL 8)                          │
│  • identity, devices, subscriptions                                  │
│  • gateway registry: managed + private, ownership, eligibility       │
│  • health & capacity ingestion (from gateway agents)                 │
│  • RouteShift selection engine (scoring, policies, failover)         │
│  • provisioning queue → durable operations → agent pulls → acks      │
│  • NEVER carries user internet traffic                               │
└───────────────┬──────────────────────────────────────────────────────┘
                │ authenticated outbound polling (HMAC-SHA256, signed)
                ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Gateway data plane (Linux + WireGuard + gateway-agent)               │
│  • terminates the encrypted tunnel, forwards traffic, NAT, DNS       │
│  • optional upstream ISP exit (Phase 5)                              │
│  • optional entry→exit link to another gateway (Phase 6)             │
│  • reports health, capacity, latency samples                         │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 3. Entities

| Entity | Meaning | Current table | RouteShift role |
|---|---|---|---|
| **Gateway** | A machine that terminates WireGuard tunnels | `vpn_servers` | Selection candidate. Needs an ownership discriminator (new). |
| **Gateway location** | Geographic grouping | `vpn_server_locations` | Display grouping; not sufficient to express ownership. |
| **Gateway ownership** | Who controls the gateway | *missing* | New: `managed` vs `private`, with owner user id for private. |
| **Gateway credential** | Agent authentication secret (hash only) | `gateway_agent_credentials` | Already supports any gateway the operator registers. |
| **Peer assignment** | One device peer on one gateway | `gateway_peer_assignments` | The unit of provisioning; already real and durable. |
| **Route assignment** | Entry/exit pair for a device | `gateway_assignments` (`entry_server_id`, `exit_server_id`) | Models multi-hop shape, but today it is written only by the manual `/servers/assign` endpoint and is **not** consumed by the agent connect path. Phase 6 must integrate or replace it deliberately. |
| **Gateway health** | Health samples | `vpn_server_health` | Input to selection. |
| **Gateway operations** | Durable provisioning queue | `gateway_operations` | Provisioning channel; reused unchanged. |

### 3.1 Ownership discriminator (new, Phase 2/4)

`vpn_servers` gains an ownership model rather than a parallel table, so that
existing managed gateways keep working with no data backfill:

```
ownership_type   ENUM('managed','private') NOT NULL DEFAULT 'managed'
owner_user_id    CHAR(26) NULL          -- set only for private gateways
visibility       ENUM('public','private') NOT NULL DEFAULT 'public'
display_name     VARCHAR(128) NULL      -- e.g. "My Private Gateway"
```

Rules:

* `managed` → `owner_user_id IS NULL`, visible to every eligible user.
* `private` → `owner_user_id` = the owning user; visible only to that user
  (and to operators/admins) **and** only after ownership verification.
* A gateway may not be both. Enforced by a CHECK-style validation in the
  service layer plus a migration assertion.
* `private` gateways are still `vpn_servers` rows and therefore still use
  the **same** provisioning path, the **same** agent contract and the **same**
  peer lifecycle. No parallel data plane is introduced.

The exact DDL is specified in `ROUTESHIFT_IMPLEMENTATION_ROADMAP.md` §Phase 4
and will ship as a new additive migration (`0010_*`). It is **not** applied in
this phase.

---

## 4. Control-plane components

| Component | Responsibility | Today |
|---|---|---|
| Gateway registry | Register managed + private gateways, ownership, eligibility, capacity | `backend/src/services/servers.service.js`, `backend/src/routes/servers.routes.js`, `backend/src/routes/gateways.routes.js` |
| Provisioning | Queue operations, wait for agent ack, only then issue config | `backend/src/services/gatewayProvisioning.service.js` — **implemented and real** |
| Health ingest | Record health/capacity/latency samples | `updateServerHealth()` — **implemented** |
| Selection | Choose a gateway for a request | `getRecommendedServer(mode, region)` — capacity policy + random tie-break only. Connect passes `agentEligible: true`; the public `/servers/recommended` route currently does **not** (Phase 3 hardening) |
| Assignment lifecycle | Assign/release entry+exit for a device | `assignGateway()` / `releaseGateway()` — implemented |
| GeoShift | Switch a device's peer to another country | `backend/src/services/geoshift.service.js` — implemented as a RouteShift operation |
| Agent transport | Signed pull + ack | `backend/src/middleware/gatewayAgentAuth.js`, `backend/src/routes/gatewayAgent.routes.js` — implemented |

### 4.1 Selection engine — target contract

Input (per request):

```
{ deviceId, userId, mode, requestedCountry?, requestedOwnership?,
  measured: { latencyMs?, lossPct?, stability? }, policyOverrides? }
```

Output:

```
{ gatewayId, ownership, location, score, scoreBreakdown, fallbackChain[] }
```

Scoring inputs (Phase 7): availability, measured latency, packet loss,
connection stability, capacity score, geographic preference, ISP-exit
availability, user routing preference. **Every score component must come from
a stored measurement or a recorded health sample.** No synthetic values.

`scoreBreakdown` must be returned to the client so the UI can explain the
choice — the brief forbids unexplained automatic behaviour.

### 4.2 Failover

Current GeoShift behaviour (honest baseline): the old peer is revoked first
and confirmed gone, **then** the new peer is provisioned; no new config is
issued until the new peer is ACTIVE, and a revocation timeout aborts with
`GEOSHIFT_REVOKE_TIMEOUT`. There is a tunnel gap during a switch — the app
must not claim continuous protection across it.

Target behaviour for automatic switching:

1. never issue a new configuration before the replacement peer is confirmed
   ACTIVE,
2. keep the old peer in `REVOKING` when confirmation times out and **not**
   issue a new configuration,
3. never expose traffic outside the tunnel during the transition —
   make-before-break (provision new, confirm, switch client, revoke old)
   is the Phase 7 goal and must be proven on hardware before claiming it,
4. record the reason (health, capacity, user request) for auditability.

---

## 5. Data-plane components

The gateway data plane is unchanged by RouteShift:

* WireGuard termination for device peers (`wg` interface `wg0`, address pool
  per gateway, `10.66.0.0/24` default).
* IP forwarding, NAT, DNS forwarding, nftables default-drop policy with the
  managed UDP port allowed.
* gateway-agent: authenticated **outbound** polling only. No inbound SSH
  access, no arbitrary remote command execution.
* The agent may execute a **scoped** `wg set wg0 peer …` rule through a
  single sudoers entry (`gateway-agent/README.md`, `infra/scripts/install-gateway.sh`).

Private gateways run the **same agent**, configured with a credential that is
scoped to that gateway. There is no second agent implementation.

---

## 6. Independent ISP exit routing (Phase 5)

An ISP exit is the upstream network a gateway forwards Internet-bound traffic
into. A gateway may therefore offer more than one exit (e.g. two upstream
ISPs, or a local ISP versus a transit provider).

Model:

```
gateway_exits
  id, gateway_id, label, isp_name, country_code, city,
  public_ip, status(active|draining|offline), capacity_score
```

The gateway agent reports which exits it can currently offer; the control
plane exposes them through the gateway inventory; the selection engine can
prefer an exit by ISP or geography.

Honest limits (must appear in the UI and the docs):

* Websites see the **exit's** public IP, not the user's local public IP.
* The user's ISP still observes that the device is talking to a VPN endpoint
  (address, timing, volume). RouteShift does **not** make a user invisible
  to their ISP, and the product must never claim that it does.
* Geo-location databases are approximate; the app must not present an exit IP
  as a guaranteed location.

---

## 7. Multi-hop (Phase 6, optional)

```
Phone ──WireGuard──► Entry gateway ──secured link──► Exit gateway ──► ISP exit ──► Internet
```

Requirements:

* separate entry and exit roles per gateway (`vpn_servers.role`:
  `entry|exit|both`),
* authenticated gateway-to-gateway communication (mTLS or an agent-issued
  credential; never a raw shared secret in configuration files),
* independent routing policies per hop,
* secure key management (per-hop WireGuard keys, generated on the gateway,
  never issued by the control plane),
* failure detection and clear latency reporting per hop,
* loop protection (hop id + TTL on the inner tunnel),
* correct DNS handling (no DNS at the entry hop for exit-bound queries),
* **no traffic leakage during route changes** — the phone keeps its tunnel to
  the entry gateway; only the entry→exit link changes.

The existing `gateway_assignments(entry_server_id, exit_server_id)` shape
already supports the data model; the missing pieces are the link protocol,
the role model and the agent work.

Multi-hop is **not** implemented before single-hop is physically validated on
real hardware, because it increases infrastructure cost and latency and
multiplies failure modes.

---

## 8. Mobile application responsibilities

* Route selection UI must show ownership clearly and must only list gateways
  the control plane reports as eligible and healthy.
* The app requests a route, receives a **peer config** for the selected
  gateway, and connects natively through `VpnService` + WireGuard.
* The app never receives gateway private keys; it never receives an exit
  gateway's private key; it never sees traffic of other users.
* The app shows the **actual** tunnel state from the native service
  (handshake confirmed, bytes transferred), never a simulated "connected".
* Switching gateways while connected is a RouteShift operation with
  revoke-then-provision ordering.

---

## 9. What this design deliberately reuses

| Existing component | Reuse |
|---|---|
| `gateway_peer_assignments` lifecycle | unchanged — private gateways use it |
| `gateway_operations` durable queue | unchanged |
| `gateway_agent_credentials` + HMAC contract | unchanged |
| `vpn_server_health` samples | unchanged, extended for exit/hop reporting |
| GeoShift service | becomes a RouteShift operation |
| `gateway_assignments` entry/exit columns | shape reused for multi-hop; Phase 6 decides integration vs replacement (today manual-endpoint only) |
| MySQL 8 + migrations 0001–0009 | unchanged, new work is additive migrations |

No new service, no second database, no second agent, no parallel tunnel
implementation.

---

## 10. Explicitly out of scope for RouteShift

* Replacing WireGuard.
* Moving user traffic through the control plane.
* Any transport obfuscation before a separate security review (Phase 7).
* Automatic multi-hop by default.
* Automatic gateway switching without a confirmed replacement route.
* Fabricated latency, loss or capacity values.

---

## 11. Related documents

* `ROUTESHIFT_GATEWAY_OWNERSHIP.md` — ownership and authorization model.
* `ROUTESHIFT_IMPLEMENTATION_ROADMAP.md` — phase-by-phase delivery plan.
* `ROUTESHIFT_SECURITY_REQUIREMENTS.md` — security requirements per phase.
* `docs/GATEWAY_AGENT_CONTRACT.md` — the authenticated agent transport.
* `docs/KE_GATEWAY_RUNBOOK.md` — single-gateway deployment (Phase 3 entry).
* `M3_8_GATEWAY_VALIDATION_REPORT.md` — outstanding physical validation.
