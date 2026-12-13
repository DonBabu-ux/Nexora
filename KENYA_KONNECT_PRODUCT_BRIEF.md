# KENYA KONNECT — PRODUCT BRIEF (Authoritative Product Brief)

> **Status:** Authoritative product brief following the official rebranding decision
> of 2026-12-13. The original engineering specification is preserved verbatim in
> `PROJECT_BRIEF.md` (sections 1–19 + continuation + the appended Part 4
> rebrand decision). This document is the **product-level** brief: identity,
> scope, the RouteShift capability and the current reality of the codebase.
>
> **Supersedes:** the product-name and routing-capability sections of
> `PROJECT_BRIEF.md`. Does **not** supersede the engineering/security rules of
> `PROJECT_BRIEF.md`, which remain in force.

---

## 1. Identity

| Item | Value |
|---|---|
| Official product name | **Kenya Konnect** |
| Previous working name | NEXORA (technical identifiers still carry it — see §7) |
| Core networking feature | **RouteShift** |
| Product category | Intelligent networking, privacy and VPN platform |
| Platform | Android first (React Native + TypeScript, native Kotlin VPN layer) |
| Audience | International, Kenya-first gateway deployment as the practical starting point |

RouteShift is the user-visible name of the intelligent traffic-routing
capability. It is **not** a new tunnel protocol and **not** a rename of the
existing WireGuard-based data plane: it is the selection, ownership and
routing layer that decides *which* gateway carries a session and *how* traffic
leaves it.

### Tagline (carried forward)

"Your internet. Your intelligence. Your control."

---

## 2. What the product is

Kenya Konnect is a secure connectivity platform with an intelligent routing
core. It combines:

1. **Encrypted VPN connectivity** (Android `VpnService` + WireGuard tunnel
   library + GoBackend), operated independently of the UI.
2. **RouteShift** — ownership-aware gateway selection, ISP exit selection,
   optional multi-hop, and measurement-driven routing.
3. **Privacy and security engines** — privacy diagnostics, leak checks,
   Wi-Fi protection, threat filtering, ISP privacy shield, fortress-style
   fail-closed behaviour.
4. **Private networking** between trusted devices (PrivateSphere).
5. **Data and network intelligence** — usage accounting, connection
   performance records, network profiles.

### Explicit non-goals for now

* No multi-hop before single-hop has been physically validated on real
  hardware (see `M3_8_GATEWAY_VALIDATION_REPORT.md`).
* No automated transport obfuscation before a separate security review.
* No purchase or rental of hosting without explicit operator authorisation.
* No fabrication of gateway locations, latency values or connection states.

---

## 3. RouteShift — official capability definition

RouteShift is defined by a **hybrid gateway model, managed-first**:

### A. Kenya Konnect managed gateways (default)

Kenya Konnect operates, rents or partners with gateway infrastructure in
several regions. Managed gateways are the default path for ordinary users:

* open the app → see available gateway locations → select one → press
  Connect → a **real** encrypted tunnel is established → the app shows the
  **actual** native tunnel state → switch gateways → disconnect safely.

The control plane owns discovery, eligibility, health, capacity, assignment
and policy. The **gateway** carries the traffic; the backend API never
proxies user internet traffic.

### B. User-owned private gateways (advanced)

Users may register infrastructure they control — a personal Linux server, a
home router with VPN capability, a business gateway, a private cloud server, a
gateway on a different ISP. Registration requires proof of control,
authentication, health reporting and is revocable. A user cannot attach an
arbitrary third-party host they do not control.

### C. Ownership-aware selection

The routing engine distinguishes managed gateways from private gateways and
the UI makes ownership explicit, e.g.

```
Kenya Konnect — Germany
Kenya Konnect — Kenya
My Private Gateway — Nairobi
My Business Gateway — London
```

Only gateways that are actually deployed, verified and healthy may appear.

Detailed contracts: `ROUTESHIFT_ARCHITECTURE.md`,
`ROUTESHIFT_GATEWAY_OWNERSHIP.md`, `ROUTESHIFT_SECURITY_REQUIREMENTS.md`.
Delivery order: `ROUTESHIFT_IMPLEMENTATION_ROADMAP.md`.

---

## 4. Relationship to the existing engine set

`PROJECT_BRIEF.md` defines eleven engines. RouteShift does **not** replace
them; it is the routing capability that several of them already anticipated.

| Existing engine | Status in this repository | Relationship to RouteShift |
|---|---|---|
| ANI — Adaptive Network Intelligence | Partially implemented: connection performance records, gateway health table, mode-based capacity policy | **Feeds RouteShift.** ANI produces the measurements (latency, loss, stability, capacity); RouteShift decides the route. |
| GeoShift — IP / virtual-location management | Implemented as a real switch: revoke the old peer, provision a new peer in the target country, issue config only after agent confirmation | **Becomes a RouteShift operation.** GeoShift is the user-facing "change my virtual location" action on top of RouteShift. |
| PathFusion — multipath/interface failover | Partially implemented (network-change monitoring, reconnect logic in the native service) | Complementary: it moves between *local* interfaces (Wi-Fi ↔ mobile), RouteShift chooses the *gateway path*. |
| Privacy Guardian / Fortress Mode / ISP Privacy Shield / Wi-Fi Shield / ThreatSense / Leak Sentinel | Partially implemented (diagnostics, privacy events, security settings, threat-feed tables) | Unchanged by this decision; they consume the same connection/session records RouteShift produces. |
| DataSense | Implemented (usage accounting, budgets) | Unchanged. |
| PrivateSphere | Schema + service scaffolding present | Unchanged; separate from gateway ownership (a private *device* network is not a private *gateway*). |

**Naming caution:** the term "GeoShift" already exists in the codebase
(`backend/src/routes/geoshift.routes.js`, migration `0002`). RouteShift is
the umbrella capability; GeoShift remains one of its operations. No code
rename is performed in this phase.

---

## 5. Current implementation reality (honest status)

| Area | State |
|---|---|
| Android app | Builds and ships. React Native 0.74.5 + native Kotlin `VpnService`/WireGuard. Release APK contains the bundled JS (`assets/index.android.bundle`) and starts without Metro — verified in CI run `49102024994` (see `ANDROID_BUNDLE_FIX_REPORT.md`). |
| Control plane | Node.js + Express + MySQL 8, migrations 0001–0009, backend unit tests 17/17. |
| Gateway agent | Pull-model agent with HMAC-SHA256 request signing, nonce replay protection, durable operation queue, scoped `wg` sudo rule. Agent unit tests 10/10. |
| Real gateway | **Not yet validated.** The Kenya-first gateway deployment and physical-device tunnel test are operator-dependent and still outstanding (`M3_8_GATEWAY_VALIDATION_REPORT.md`, `docs/KE_GATEWAY_RUNBOOK.md`). |
| RouteShift managed routing | Single-hop only, via `GET /api/v1/servers`, `GET /api/v1/servers/recommended`, `POST /api/v1/servers/assign`, and the GeoShift rotation flow. |
| RouteShift private gateways | **Implemented in code, not hardware-validated.** Ownership columns + enrolment/proof-of-control + owner-scoped APIs/UI shipped (migration `0010`); a real user-controlled gateway test is still required before opening registration. See `ROUTESHIFT_GATEWAY_OWNERSHIP.md`. |
| ISP exit selection | **Implemented in code, not hardware-validated.** Exit inventory/reporting/selection shipped (migration `0011`); per-exit NAT still needs host-level validation. |
| Multi-hop | **Implemented in code, not hardware-validated.** Roles + authenticated link establishment/acks shipped (migration `0012`); link interfaces must be operator-preprovisioned per gateway and proven on hardware. Off by default. |
| Intelligent routing | **Scoring implemented in code.** Measured-input ranking with `scoreBreakdown` (capacity, pool headroom, fresh latency/loss, heartbeat age); make-before-break GeoShift. Automatic switching remains policy-gated and hardware-unproven. |

---

## 6. Scope of this brief

This brief governs:

* product naming and display strings,
* the RouteShift capability definition and its ownership model,
* the phase ordering in `ROUTESHIFT_IMPLEMENTATION_ROADMAP.md`,
* the honesty rules that already apply (no fabricated locations, no fake
  connection states, no traffic through the control plane, no private keys off
  the device).

It does **not** authorise:

* renaming the Android application ID (`com.nexora.app`) or the Kotlin
  packages (`com.nexora.vpn.*`),
* changing the gateway-agent wire contract (`x-nexora-*` headers, contract
  version `1`),
* changing the device proof-of-possession message prefix
  (`nexora.device.register.v1:`),
* renaming database objects, API routes or environment variables,
* any paid infrastructure purchase.

Those are deferred to the migration plan in
`KENYA_KONNECT_REBRANDING_REPORT.md` (§7).

---

## 7. Naming policy

| Category | Rule | Examples (unchanged for now) |
|---|---|---|
| Display name | Always "Kenya Konnect" | app label, legal pages, docs, onboarding |
| Feature name | Always "RouteShift" for intelligent routing | network screen, routing docs |
| Technical identifiers | Keep until a planned migration | `com.nexora.app`, `com.nexora.vpn`, `NexoraVpn` native module, `x-nexora-*` headers, `nexora.device.register.v1:`, `nexora_wg_private` keystore alias, `nexora_access` storage keys, `nexora-agent` system user, `nexora` nft table, `nexora-control-plane` service id, `NEXORA_PUBLIC_BASE_URL`, `NEXORA_AGENT_ENV_FILE`, DB defaults `nexora`/`nexora` |
| Historical records | Keep verbatim, add a rename banner | `M2_STATUS.md` … `M8_STATUS.md`, `M0_REPORT.md`, `M3_7`/`M3_8` validation reports |

---

## 8. Relationship to the original brief

`PROJECT_BRIEF.md` remains the authoritative **engineering** specification
(architecture separation, security rules, database/API design, testing
strategy, development rules). This file does not replace it. Where the two
disagree on the product name, this file wins; where they disagree on
engineering or security rules, `PROJECT_BRIEF.md` wins.
