# NEXORA — Technical Blueprint (v0.1)

**Date:** 2026-12-08  
**Status:** Architecture/blueprint only. No production app code implemented yet.  
**Source of truth:** `NEXORA/PROJECT_BRIEF.md` (sections 1–19). This blueprint follows the spec's "First Task" (Section 19) and makes sensible defaults where decisions were unresolved; assumptions are labeled.

## 0. Executive summary

NEXORA is a commercial intelligent network platform (Android-first) built on a **WireGuard data plane** and a small **control plane** (auth/device/gateway/config/billing/policy). The product is not "just a VPN": it layers network intelligence (ANI), privacy verification (Privacy Guardian + Leak Sentinel), public-Wi-Fi protection (Fortress/Wi-Fi Shield), IP/location controls (GeoShift), threat filtering (ThreatSense), data management (DataSense), and trusted-device private networking (PrivateSphere), all driven by one policy engine.

**Default strategic choice:** ship a reliable, honest, low-cost **single-hop WireGuard VPN + kill switch + DNS/IPv6 leak protection + basic ANI/DataSense** first (Phases 1–3), then add multi-region GeoShift (Phase 4), then intelligence/advanced features. Defer true multipath bandwidth aggregation and complex mesh features until measured demand and protocol/server support exist.

**Implemented now:** nothing (spec saved only). **Proposed in this blueprint:** everything below.

---

## 1. Finalized product architecture

### 1.1 System shape (modular monolith + dedicated gateways)

```
[Android App]
  React/Vite/Ionic UI  <->  Capacitor Bridge  <->  Kotlin Native Core
                                                     |- VpnService + WireGuard (GoBackend/Tunnel)
                                                     |- Foreground Service + Notification
                                                     |- Network callbacks (Wi-Fi/cell/captive)
                                                     |- Local policy engine + ANI/DataSense collectors
                                                     |- Local secure key store (Android Keystore)
                                                     |- Leak checks / DNS checks (on-device)
        | HTTPS (REST, JSON, TLS)
        v
[Control Plane - Node/Express modular monolith]
  Auth | Devices | Orchestration | Gateway Registry | Subscriptions/Payments
  Policy | ThreatFeed Metadata | Admin API | Metrics ingest (minimal, consented)
        | MySQL (source of truth)   | Redis+BullMQ (jobs/rate/cache)
        | SSH/Ansible (provisioning) / Agent pull (gateway config)
        v
[Data Plane - Linux VPN Gateways (per region)]
  WireGuard (wg) | nftables | IP forwarding | Unbound (DNS resolver/filter)
  gateway-agent (health/metrics/policy pull) | Prometheus node exporter
        ^
        | Encrypted WireGuard tunnel (UDP; TCP/443 fallback later)
        |
[Android App data traffic NEVER touches control plane]
```

### 1.2 Component relationships

- **UI (JS)** renders state and issues intents; it never holds private keys or controls packets.
- **Native core (Kotlin)** owns VPN lifecycle, WireGuard config, tunnel state, kill switch, network transitions, diagnostics, and local enforcement. It is the source of truth for "Connected".
- **Control plane** authenticates users/devices, registers device *public* keys, selects gateways, returns peer/config material, manages subscriptions/entitlements, serves threat-feed metadata, and collects *minimal* opted-in operational metrics. It never sees private keys or user traffic.
- **Gateways** carry encrypted user traffic, resolve DNS (Unbound), apply DNS blocklists, enforce routing/firewall, and emit health metrics.
- **Policy engine** (shared model, enforced locally on Android; server supplies signed policy/entitlements) resolves mode conflicts (Everyday/Fortress/Max Privacy/Economy) into one effective config.

### 1.3 Core design principles

- Control plane != data plane (hard rule).
- Private keys generated and stored on-device only.
- Fail-closed where supported/requested; never silently fail open in Fortress.
- Honest UI: real tunnel state, real measurements, real scores.
- Minimal data collection; no browsing/DNS/content history.
- Modular monolith first; split only when measured need exists.

---

## 2. Recommended technology stack and reasons

| Layer | Choice | Why | Notes/alternatives |
|---|---|---|---|
| Mobile UI | React + Vite + JavaScript/JSX + CSS | Spec-mandated; fast iteration; small team; works in Capacitor WebView | TypeScript later for safety (defer to reduce initial friction) |
| Mobile shell | Ionic/Capacitor (Capacitor 6+) | Spec-mandated; native plugin bridge to Kotlin | — |
| Native VPN | Kotlin + Android `VpnService` + WireGuard Android (`wireguard-android` / tunnel GoBackend) | Spec-mandated; proven; kernel/userspace handling; foreground service support | GoBackend userspace for broad device compat; kernel module not available on stock Android |
| Local storage (app) | Android Keystore + EncryptedSharedPreferences/SQLCipher (minimal) | Protect keys/tokens/config | Keep secrets out of JS |
| Backend | Node.js (LTS) + Express | Spec-mandated; simple modular monolith; good ecosystem | Fastify acceptable alternative |
| DB | MySQL 8 (InnoDB) | Spec-mandated; relational integrity for billing/devices | Postgres viable, but spec chose MySQL |
| Cache/queue | Redis + BullMQ | Spec-mandated; jobs (health rollups, webhooks, feed updates), rate limits | — |
| Gateway OS | Ubuntu Server LTS (24.04) | Stable, well-supported | Debian also fine |
| VPN | WireGuard (`wg`, `wg-quick`/systemd) | Spec-mandated; modern, fast, small attack surface | — |
| Firewall/NAT | nftables | Spec-mandated; modern Linux firewall | — |
| DNS | Unbound (+ blocklist feed) | Spec-mandated; local resolver, DNSSEC capable, filtering | — |
| Provisioning | Ansible + cloud-init | Repeatable, low-cost, auditable | — |
| Metrics | Prometheus + Grafana + node_exporter + lightweight gateway-agent | Spec-mandated; self-hostable | — |
| Payments | Paystack + M-Pesa (Daraja) (+ Stripe later) | Spec-mandated for Africa/global | Provider abstraction layer |
| Auth tokens | Short-lived JWT access + rotating refresh tokens (server-stored hashed) | Simple, stateless-ish, revocable | — |

**Sensible default:** JavaScript (not TS) for v0 to match spec/velocity; add TS when codebase stabilizes. Use Capacitor plugin for all VPN actions (connect/disconnect/status/diagnostics).

---

## 3. Complete system architecture diagram

```
                          +---------------------------+
                          |      Admin Dashboard      |
                          | (separate web, RBAC/MFA)  |
                          +-------------+-------------+
                                        | HTTPS (admin VPN/IP allowlist)
                                        v
+--------------------+        +-------------------------------+        +------------------+
|   Android Client   |<HTTPS->|        CONTROL PLANE          |        |  Payment Rails   |
|--------------------|        |-------------------------------|        | Paystack / M-Pesa|
| React/Ionic UI     |        | Express API (modular monolith)|<webhook| (server-verified)|
| Capacitor Bridge   |        |  - Auth/Identity              |------->+------------------+
| Kotlin VPN Core    |        |  - Devices/Keys (public only) |
|  - VpnService      |        |  - Gateway registry/orchestr. |
|  - WireGuard       |        |  - Subscriptions/Entitlements |
|  - Foreground Svc  |        |  - Policy/GeoShift            |
|  - Policy Engine   |        |  - Threat feed metadata       |
|  - ANI/DataSense   |        |  - Admin + Audit log          |
|  - Leak Sentinel   |        |  - Metrics ingest (minimal)   |
|  - Keystore        |        +-------+-------------+---------+
+----+----------+----+                |             |
     |          |                     | MySQL       | Redis/BullMQ
     |          |                     v             v
     |          |              +-----------+  +-----------+
     |          |              |  MySQL 8  |  |  Redis    |
     |          |              | (primary) |  | jobs/rate |
     |          |              +-----------+  +-----------+
     |          |
     |          |  WireGuard UDP tunnel (data plane)  +-----------------------------+
     |          +=====================================>|  GATEWAY (region: KE/DE/US) |
     |                                               |-----------------------------|
     |   DNS inside tunnel ------------------------->|  WireGuard (wg0)            |
     |                                               |  nftables (NAT, kill rules) |
     |                                               |  Unbound DNS + blocklists   |
     |                                               |  gateway-agent (health)     |
     |                                               |  node_exporter              |
     |                                               +--------------+--------------+
     |                                                              | forward
     |                                                              v
     |                                                        [ Public Internet ]
     |                                                              ^
     +-- (NO user traffic to control plane) ------------------------+

CONTROL PLANE: auth, keys(public), config, billing, health, policy. 
DATA PLANE: encrypted packets, routing, DNS, filtering. SEPARATED.
```

---

## 4. Control-plane and data-plane design

### 4.1 Control plane (Node/Express modular monolith)

**Modules (one deployable, clear internal boundaries):**
- `identity`: register/login/refresh/logout, password hashing (argon2), MFA-ready, session/device binding.
- `devices`: register device, store WireGuard *public* key, list/revoke, device limits per plan.
- `orchestration`: gateway selection, peer assignment, config assembly, IP allocation, rotation.
- `gateways`: registry, health ingestion, capacity, region metadata, maintenance state.
- `billing`: plans, subscriptions, entitlements, Paystack/M-Pesa initiate + verified webhooks (idempotent).
- `policy`: mode/feature entitlements, threat-feed versions, signed policy bundles.
- `network-intel`: aggregates *non-content* gateway/network health for recommendations (no browsing data).
- `admin`: RBAC admin endpoints (separate router, stricter auth/audit).
- `audit`: append-only security/audit events.

**Key flows:**
- **Register device:** app generates WireGuard keypair locally -> sends public key + device metadata -> server allocates tunnel IP, creates gateway peer (via agent), returns config (server pubkey, endpoint, allowedIPs, DNS, keepalive, session id).
- **Connect:** app requests recommended gateway (region/mode) -> control plane checks entitlement + capacity + health -> returns signed connection bundle -> app applies to local WireGuard tunnel. Traffic flows device<->gateway only.
- **Rotate IP/GeoShift:** app requests rotation -> control plane assigns new peer/endpoint (same region = IP rotation; different region = GeoShift) -> app performs make-before-break switch where possible (new tunnel up, verify handshake, then cutover) -> old peer revoked.
- **Webhook (payment):** provider -> server verifies signature -> idempotent upsert by provider event id -> transaction -> entitlement update.

### 4.2 Data plane (per gateway)

- WireGuard interface `wg0` (UDP 51820 default; 443/53 fallback port option later for restrictive nets — noted as feasibility item).
- `nftables`: NAT masquerade, default-forward rules for wg0, MSS clamping, rate limits, block non-tunnel admin exposure; optional per-peer restrictions.
- Unbound on gateway (or private resolver) for DNS; DNS pushed to clients as tunnel DNS. Blocklists applied via local RPZ/response policy for ThreatSense (domain-only, no query logging of user identities).
- No HTTP proxy for user traffic. No packet inspection of content.
- Gateway-agent: authenticated pull/push to control plane (mTLS or signed tokens) to report health/capacity and receive peer add/remove/config updates. Admin SSH restricted by key + allowlist.

### 4.3 Separation guarantees (enforced)

- Different hosts/roles: control plane and gateways are separate servers (even if small at start, logically/network-separated; never same process path for traffic).
- Security groups/firewall: control plane exposes 443 only (public API) + admin restricted; gateways expose WireGuard port + restricted admin/metrics.
- No route/NAT from control plane to act as user egress. Code review rule + infra test.

---

## 5. Android VPN implementation approach

### 5.1 Native components (Kotlin)

- **`NexoraVpnService` (extends `VpnService`)**: owns tunnel, builds `Builder()` (addresses, DNS, routes, MTU, allowed/disallowed apps per policy), establishes interface, passes to WireGuard backend.
- **WireGuard integration**: `com.wireguard.android:tunnel` (GoBackend) + config model; keypair via WireGuard lib; private key persisted in Android Keystore-backed storage (never JS, never backend).
- **Foreground service**: persistent notification (required) showing real state/country/latency; `foregroundServiceType` as required by target SDK; graceful start/stop.
- **VPN permission**: `VpnService.prepare()` flow via Capacitor plugin; explicit user consent.
- **Lifecycle/state machine**: `DISCONNECTED | CONNECTING | CONNECTED | RECONNECTING | BLOCKED_FAIL_CLOSED | ERROR` — single source of truth in native, emitted to JS.
- **Network handling**: `ConnectivityManager.NetworkCallback` for default network changes (Wi-Fi<->cell, loss, captive portal capability). On change: debounce, re-evaluate policy, re-handshake/reconnect; make-before-break when rotating.
- **Always-on / Block-without-VPN**: detect/support Android system settings; surface guidance in UI; when system "block without VPN" is on, respect it; in Fortress, prompt user to enable.
- **Reconnect**: exponential backoff with jitter, cap, and network-availability gating; session-aware (no pointless reconnect loops).
- **Captive portal**: detect captive (`NET_CAPABILITY_CAPTIVE_PORTAL` / probe) -> move to controlled `PORTAL_AUTH` state: temporarily relax tunnel for portal flow (explicit user action + clear warning) OR use system captive portal notification; immediately re-enforce tunnel after access granted. Never silently disable protection.
- **Kill switch / fail-closed**: use VpnService routing (full tunnel) + `setBlocking(true)` where appropriate; on tunnel drop in Fortress/lockdown, block traffic (no fallback routes) until reconnected or user explicitly disconnects. Also guide to system Always-on+Block.

### 5.2 Capacitor plugin contract (JS <-> Kotlin)

Methods/events (all real, no mocks): `prepareVpn()`, `connect(configBundle)`, `disconnect()`, `getStatus()`, `rotate(request)`, `runDiagnostics()`, `getDataUsage()`, `setMode(policy)`, `listTrustedNetworks()`, `trustNetwork(ssidHash)`. Events: `stateChange`, `networkChange`, `diagnosticResult`, `threatEvent`, `usageTick`.

### 5.3 Data/diagnostics on-device

- Latency/jitter/loss: lightweight probes through tunnel to gateway/known endpoints (real measurements only; display "unavailable" if not measured).
- Leak Sentinel: check public IP (via tunnel), DNS resolver identity, IPv6 reachability; compare against expected gateway. Real checks, real results.
- DataSense: `NetworkStatsManager` (with permission/grants as available) + local counters; be transparent about limits per Android version.

### 5.4 Android limitations (explicit)

- No true multipath bandwidth aggregation from WireGuard alone.
- Per-app usage/visibility varies by Android version and permissions.
- Captive portal behavior varies by OEM.
- Some OEMs kill background services aggressively; mitigate with foreground service + user guidance + OEM-specific hints.
- Hotspot/fake-AP detection is heuristic/limited (signal, security type, gateway/DNS anomalies) — never claim certainty.

---

## 6. VPN gateway deployment approach

- **Per-region VPS** (Ubuntu 24.04) provisioned via cloud-init + Ansible playbook (idempotent).
- **WireGuard**: keypair per server, peers managed by gateway-agent; IP pool per gateway (e.g., `10.66.x.x/16` segmented), NAT to public egress.
- **nftables**: default deny inbound except WG port + SSH (allowlist) + metrics (private); allow forwarding wg0->eth0; masquerade; clamp MSS; rate-limit.
- **Unbound**: local resolver for clients; DNSSEC; blocklist RPZ for ThreatSense categories; no per-user query logging.
- **gateway-agent** (small Node/Go or Python service): registers with control plane, heartbeats health/capacity, pulls signed peer changes, applies `wg set`, reports metrics. Runs as systemd service.
- **Hardening**: SSH keys only, no password, fail2ban, unattended security updates, minimal packages, separate admin user, auditd, encrypted backups of config (not keys in plaintext offhost).
- **Observability**: node_exporter + WireGuard exporter; Prometheus scrapes (over private/admin net/VPN) to central Grafana.
- **Capacity**: start small (e.g., 2 vCPU/2-4GB) per region; measure; scale vertically then horizontally (add gateway records, no app rewrite).

---

## 7. Database architecture

MySQL 8, InnoDB, utf8mb4. All tables: `id` (BIGINT PK, ULID/UUID stored as binary(16) or char(26) — default char(26) for simplicity), `created_at`, `updated_at` timestamps. Foreign keys enforced. Sensitive ops in transactions.

### 7.1 Core tables (spec + necessary additions)

**User & identity**: `vpn_users` (email/phone hash, password_hash argon2, status, plan_tier cache), `user_sessions` (user_id, device_id, refresh_token_hash, expires_at, revoked_at), `user_security_settings` (user_id, mfa_enabled, default_mode, kill_switch_pref).  
**Devices**: `vpn_devices` (user_id FK, device_fingerprint_hash, platform, model_label, status, last_seen_at, revoked_at), `device_public_keys` (device_id FK, public_key, key_version, active, created_at) — private keys NEVER stored.  
**Infra**: `vpn_server_locations` (country_code, city, region_label, lat/lon optional coarse, active), `vpn_servers` (location_id FK, provider, hostname, public_ip, wg_public_key, wg_port, status, capacity_score), `gateway_capacity_metrics` (server_id FK, cpu, mem, net_util, active_sessions, bandwidth_gb, latency_ms, packet_loss, recorded_at) [time-series-lite; roll up/prune], `vpn_server_health` (server_id FK, status, last_heartbeat_at, failure_reason), `gateway_assignments` (connection/session mapping: device_id, server_id, tunnel_ip, assigned_at, expires_at, active).  
**Connections/usage**: `vpn_connections` (user_id, device_id, server_id, entry_server_id nullable for multi-hop, exit_server_id, mode, started_at, ended_at, end_reason, bytes_up/down) — **no destination history**, `vpn_usage` (user_id/device_id, period, bytes_up/down, cost_estimate), `connection_performance` (connection_id or server_id aggregate, latency/jitter/loss sample, recorded_at) — numeric only.  
**Billing**: `vpn_plans` (code, name, price, currency, limits_json, active), `vpn_subscriptions` (user_id, plan_id, status, provider, provider_ref, current_period_start/end, cancel_at), `vpn_payments` (user_id, subscription_id, provider, provider_event_id UNIQUE, amount, currency, status, idempotency_key, verified_at, raw_ref).  
**Network intelligence (privacy-conscious)**: `network_profiles` (user_id/device_id, preferred_region, stability_score, avg_latency, data_pattern_bucket, updated_at) — coarse/aggregated, `trusted_networks` (device_id, ssid_hash, bssid_hash nullable, trust_level, auto_vpn, added_at), `rotation_policies` (user_id/device_id, mode, interval_minutes, country_scope, enabled), `network_events` (device_id, event_type, severity, created_at, meta_json small) — no content/URLs.  
**Security**: `privacy_events` (device_id, event_type: dns_leak/ip_leak/kill_switch/tunnel_drop, result, created_at), `threat_feed_versions` (feed_name, version, checksum, published_at, applied_at), `blocked_domains` (feed_version_id, domain_hash/domain, category, source) — domain rules, not user queries, `security_audit_logs` (actor_type/id, action, target, ip_hash, created_at, meta_json).  
**PrivateSphere**: `private_networks` (owner_user_id, name, status), `private_network_members` (network_id, device_id, role, invited_at, accepted_at, revoked_at), `device_acl` (network_id, device_id, peer_device_id, permission, expires_at), `private_network_connections` (network_id, from_device, to_device, started_at, ended_at, bytes).  
**Ops**: `admin_users`/roles (RBAC), `idempotency_keys` (for payment/webhook/connect ops).

### 7.2 Indexing/retention rules

- Index FKs, `vpn_users.email`, `vpn_devices.user_id+status`, `vpn_servers.status+location_id`, `vpn_subscriptions.user_id+status`, `vpn_payments.provider_event_id` unique, health/metrics by `(server_id, recorded_at)`.
- Retention: raw connection performance/health metrics rolled up (e.g., 30d detail, 12m aggregate); audit logs retained per policy; no browsing/DNS history tables at all. Payment records retained per legal/accounting needs.
- Transactions: subscription activation, peer assignment, payment webhook application, device revocation.

---

## 8. API architecture

Versioned REST (`/api/v1`), JSON, TLS only. Auth: Bearer JWT access (short) + refresh (rotating, stored hashed). Device-bound where relevant. Rate limiting (Redis) per IP/user/device. Input validation (schema), consistent error envelope, request IDs, no stack traces to clients.

### 8.1 Endpoint map (initial, public)

**Auth**: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`.  
**Servers/gateways**: `GET /servers`, `GET /servers/:id`, `GET /servers/recommended?mode=&region=`.  
**Devices**: `POST /devices/register` (body includes public_key), `GET /devices`, `DELETE /devices/:id` (revoke).  
**Connections**: `POST /connections` (request config/bundle), `GET /connections/status`, `DELETE /connections/:id` (disconnect/revoke peer).  
**Network intelligence**: `GET /network/status`, `GET /network/recommendations`, `POST /network/preferences`.  
**Security**: `GET /security/status`, `GET /security/diagnostics` (server-side checks metadata), `GET /security/events`, `GET /security/threat-feed/version`.  
**Usage/DataSense**: `GET /usage`, `GET /usage/summary`, `POST /usage/budget`.  
**GeoShift**: `GET /geoshift/locations`, `POST /geoshift/rotation`, `GET /geoshift/status`.  
**Subscriptions/payments**: `GET /plans`, `POST /payments/initiate`, `POST /payments/webhook/paystack`, `POST /payments/webhook/mpesa`, `GET /subscriptions/status`.  
**PrivateSphere (phase 6)**: network/members/acl endpoints (authenticated, owner-scoped).  
**Admin (separate /api/v1/admin, RBAC+MFA+allowlist)**: gateways, users, subscriptions, feeds, incidents, metrics.

### 8.2 Security controls

- Argon2id passwords; JWT signing key rotation; refresh token revocation.
- Authorization: user can only access own devices/subscription/connections.
- Idempotency-Key for connect/payment initiate; webhook idempotency by provider event id.
- Strict schemas (reject unknown fields on sensitive endpoints).
- No gateway private keys/SSH creds/admin functions exposed publicly.
- Audit log for auth, device revoke, admin actions, config changes.

---

## 9. Security and privacy architecture

### 9.1 Key & crypto

- WireGuard keypair generated on-device (native). Private key stored in Android Keystore/Encrypted storage; only public key sent to server over TLS.
- Server stores public keys + assigns tunnel IPs. Key rotation supported (new key version, re-register peer, revoke old).
- Device revocation = server removes peer + invalidates sessions/tokens.

### 9.2 Tunnel/protection

- Full-tunnel routing (IPv4; IPv6 routed/disabled safely per capability — no IPv6 leak path: either tunnel IPv6 or block IPv6 with explicit handling).
- DNS inside tunnel to gateway Unbound (secure, filtered). No third-party DNS leak by default.
- Kill switch/fail-closed: VpnService blocking + policy; system Always-on+Block guidance/integration.
- Leak Sentinel: real checks (IP/DNS/IPv6/route) with transparent report; on failure trigger configured policy.

### 9.3 Privacy (data minimization)

- **Never collected:** browsing history, destination URLs, DNS query logs tied to user, packet contents, precise GPS history.
- **Collected (minimal):** account identifiers, device public key + coarse metadata, subscription/payment records, connection timestamps/duration/bytes/region (as needed for service/billing), gateway health metrics, optional consented diagnostics.
- Retention limits + aggregation/rollups. Clear privacy policy.

### 9.4 Threat model (honest)

- Protects: traffic confidentiality/integrity on local networks/ISP path; IP masking vs destinations; DNS leakage (when correctly configured); some domain-based threats.
- Does NOT protect: compromised device/OS, phishing entered by user, malware on device, account breaches, endpoint correlation by destination sites, global anonymity, or a malicious/compelled VPN operator (mitigated by policy/minimization, not magic).
- ISP can still see: VPN server IP, connection timing, total volume.

### 9.5 Hardening

- TLS everywhere; HSTS on web; cert validation.
- Secrets in env/secret manager, not code. DB creds least-privilege.
- Admin plane isolated (RBAC, MFA, allowlist, audit).
- Backups encrypted; restore tested.
- Incident response runbook; least-privilege service accounts.

---

## 10. Global infrastructure strategy

- **Phase A (launch/validation):** 1 control-plane VPS + 1 gateway each in KE, DE, US (3 data-plane nodes). MySQL/Redis can start on control-plane VPS (small) with backups; split when load justifies.
- **Provider choice (default assumption):** Hetzner for DE/US (strong price/bandwidth), regional provider or Vultr/DigitalOcean for KE depending on availability/latency/price — verify before purchase. Compare: egress $/TB, included TB, CPU/RAM, network, IP reputation.
- **Routing/selection:** by health + latency + load + country + policy (not distance alone). Gateway reports heartbeat every 30s; control plane marks unhealthy after missed window.
- **Expansion:** add `vpn_server_locations` + `vpn_servers` rows and provision via Ansible; app reads from API — no app rewrite.
- **Cost control:** per-user byte accounting, per-gateway caps, alerts at 70/85/100% bandwidth, no "unlimited" claim until validated.

---

## 11. Feature dependency map

```
[Foundation: Android project + backend + DB + 1 gateway + WireGuard]
    -> [Native VpnService + WG tunnel + foreground svc + keypair-on-device]
        -> [Full tunnel + DNS/IPv6 protection + real connect/disconnect state]
            -> [Leak Sentinel + Privacy Guardian diagnostics + Privacy Score]
            -> [Kill switch / fail-closed + Always-on integration]
            -> [Wi-Fi Shield + network callbacks + captive portal handling]
            -> [Fortress Mode policy]
        -> [Gateway registry + health + 3 regions]
            -> [GeoShift (country change) + Stable Identity]
            -> [IP rotation (same-country) + rotation policies]
            -> [Adaptive Network Intelligence (rule-based first)]
        -> [DataSense local metering + budgets]
        -> [Auth + devices + subscriptions + payments]
            -> [Plan entitlements / device limits]
        -> [ThreatSense DNS blocklists] (needs DNS control on gateway)
        -> [Multi-hop] (needs 2+ gateways/regions + peer chaining design)  [LATER]
        -> [PrivateSphere] (needs device auth + mesh key/ACL model)        [LATER]
        -> [PathFusion failover] (needs network callbacks + reconnect)     [MID]
        -> [True multipath aggregation] (needs MPTCP/MPQUIC research+server) [RESEARCH/LATER]
```

**Critical path to MVP:** Foundation -> Native VPN -> Full tunnel/DNS/kill switch -> 1-3 gateways -> basic UI with real state -> auth/billing minimal.

---

## 12. Development milestones

(Each milestone = small, testable; no fake functionality.)

### M0 — Blueprint (this document) ✅
- Deliverable: architecture/stack/DB/API/security/roadmap/costs/risks. No code.

### M1 — Repo scaffold (control plane + Android skeleton)
- Files: `NEXORA/backend/` (Express modular monolith skeleton, env config, health endpoint, MySQL/Redis connectors, migration runner), `NEXORA/android/` (Capacitor+React+Vite skeleton, Kotlin plugin stub), `NEXORA/infra/` (Ansible skeleton), `NEXORA/docs/`.
- Tests: server boots, `/health` returns ok, DB migration runs on empty DB, Android project builds skeleton.
- Security: no secrets committed; .env.example only.

### M2 — Auth + device registration + key model
- DB: users/devices/device_public_keys/sessions. API: register/login/refresh/logout, device register(list/revoke).
- Android: generate WireGuard keypair locally, store private key in Keystore, send public key on register.
- Tests: auth flow, revocation, key never leaves device (code review/test).

### M3 — Single gateway + real WireGuard tunnel (FOUNDATION DELIVERABLE)
- Infra: 1 Ubuntu gateway (manual+scripted) with WireGuard+nftables+Unbound.
- Backend: server/gateway records, connection config endpoint (returns peer config).
- Android: VpnService + GoBackend + foreground notification + connect/disconnect + real state.
- Tests: real tunnel from device to gateway; public IP becomes gateway IP; survives app background.
- **Deliverable:** working Android VPN connected to real server.

### M4 — Reliability & security core
- Network callbacks, reconnect/backoff, Wi-Fi<->cell transition, kill switch/fail-closed, IPv6/DNS leak protection, Leak Sentinel diagnostics, Privacy Guardian status.
- Tests: leak tests, tunnel drop, network switch, reboot (manual/device-lab).

### M5 — 3-region gateways + GeoShift basic
- Deploy KE/DE/US, health reporting, recommended gateway, GeoShift/stable identity, IP rotation.
- Tests: region switch, no real-IP exposure during rotation (make-before-break).

### M6 — Wi-Fi Shield + Fortress + ThreatSense (basic)
- Trusted networks, captive portal flow, auto-protect on untrusted Wi-Fi, DNS blocklist feed.
- Tests: captive portal, open Wi-Fi simulation, blocklist hit.

### M7 — DataSense + ANI (rule-based) + modes
- Usage/budgets, rule-based gateway selection, Network DNA (local/coarse), 4 modes unified in policy engine.

### M8 — Billing + admin + production hardening
- Paystack/M-Pesa webhooks (verified/idempotent), entitlements, admin dashboard/RBAC, monitoring/alerts, privacy policy/ToS.

### M9+ — PrivateSphere, multi-hop, PathFusion failover, multipath research
- Only after M1–M8 stable and measured.

**Assumption:** on this phone-based dev environment we can implement M1–M2 code and backend/gateway scripts; M3+ requires at least one real Android test device and one real VPS (external) for true end-to-end validation.

---

## 13. Estimated infrastructure costs (assumptions)

> **Assumptions (explicit):** low initial users (<500), light-moderate usage (avg 20–60 GB/user/month is possible for VPN; this dominates cost), 3 gateway regions, 1 control plane. Prices are approximate market ranges as of 2026-era VPS norms; verify current provider pricing before purchase. Bandwidth overage is the main risk.

| Item | Spec | Est. monthly (USD) | Notes |
|---|---|---:|---|
| Control plane VPS (2 vCPU/4GB) | API+DB+Redis small | $12–$24 | Hetzner/DO/Vultr; can split DB later |
| Gateway KE (2 vCPU/2-4GB) | VPN egress | $10–$25 | Provider/region dependent; verify KE availability |
| Gateway DE (2 vCPU/4GB) | VPN egress | $5–$15 | Hetzner EU good value |
| Gateway US (2 vCPU/4GB) | VPN egress | $6–$18 | |
| Bandwidth/egress overage | variable | $0–$100+ | **Main cost driver**; 10TB included on some plans, else $0.005–$0.01/GB |
| Backups/object storage | DB/config backups | $2–$5 | |
| Domain + DNS | nexora.app etc. | $1–$2 | |
| Monitoring (self-hosted) | Grafana/Prometheus on control plane | $0 | |
| Email/SMS (auth/support) | transactional | $0–$10 | |
| **Total low-usage baseline** | 3 gateways + control | **~$36–$100/mo** | before heavy traffic |
| **10 users x 50GB** | 500GB egress | baseline + ~$0–$10 | usually within included |
| **100 users x 50GB** | 5TB egress | baseline + ~$0–$50 | watch caps |
| **1000 users x 50GB** | 50TB egress | **$200–$600+** | needs pricing model + caps; do NOT promise unlimited |

**Cost controls:** per-plan data caps/soft caps, gateway bandwidth alerts, no "unlimited" until validated, start 3 regions only, monitor $/GB.

---

## 14. Technical risks and limitations

| Risk/limitation | Impact | Mitigation |
|---|---|---|
| Android OEM kills background VPN | Disconnects | Foreground service, persistent notification, OEM guidance, auto-reconnect, user education |
| Captive portals block VPN | User stuck/confused | Controlled portal-auth state, clear UX, auto re-enforce |
| IPv6/DNS leaks | Privacy failure | Full-tunnel v6 or block v6 safely; DNS inside tunnel; Leak Sentinel real tests |
| Fake "connected" UI state | Trust/safety failure | Native state is source of truth; JS never assumes connected |
| WireGuard = no multipath aggregation | Expectation mismatch | Be honest; implement failover first; research MPQUIC/MPTCP separately |
| Bandwidth costs explode | Business failure | Caps, monitoring, no unlimited promise, paid tiers aligned to cost |
| VPN operator trust / legal | Privacy/compliance risk | Minimize logs, clear policy, jurisdiction choice, no browsing logs, transparency |
| Gateway IP reputation/blocking | Service degradation | Reputable providers, IP rotation/region options, abuse handling |
| Multi-hop complexity/correlation | False privacy confidence | Honest claims, optional feature, evaluate collusion/correlation limits |
| Payment fraud/webhook spoofing | Revenue loss | Server-side signature verification, idempotency, no client-trusted activation |
| Keystore/key compromise on rooted device | Device-level risk | Keystore, revocation, honest limits (cannot protect compromised OS) |
| This dev environment (phone) limits builds/tests | Slow/fragile dev | Keep builds small, avoid Gradle bloat, test backend locally, use real device/VPS for VPN milestones |

---

## 15. Realistic commercial launch strategy

### Stage A — Internal alpha (M1–M4)
- Goal: real VPN works reliably on a few Android devices (1 gateway). No public launch.
- Validate: connect/disconnect, leaks, kill switch, reconnect, battery.

### Stage B — Closed beta (M5–M7)
- 20–100 testers (Kenya-first). 3 regions. Basic free/low-cost plan. Measure stability, bandwidth/user, failure modes.
- Add DataSense, Wi-Fi Shield, basic ANI. Collect consented crash/diagnostic metrics (no content).

### Stage C — Commercial beta (M8)
- Paid plans (Essential/Plus) with Paystack/M-Pesa. Enforce device limits and data/cost controls. Publish privacy policy/ToS/support.
- No "unlimited", no anonymity claims. Clear honest marketing.

### Stage D — Public launch (post-validation)
- Add Ultra/Business when features real. Expand regions based on demand/cost data. Consider independent security assessment before big claims.

**Positioning:** "Intelligent, honest network protection" for everyday users + travellers + public Wi-Fi users in Africa-first markets, expanding globally. Differentiators: Wi-Fi Shield/Fortress UX, Leak Sentinel transparency, DataSense, GeoShift controls, Kenya/Africa payment support — all grounded in real measurements.

**Go/No-Go gates:** no launch without real leak-test pass, kill-switch pass, reconnect pass, payment webhook verification, privacy policy, and cost-per-user model.

---

## Assumptions made (defaults)

1. JS (not TS) initially per spec; may migrate to TS later.
2. GoBackend (WireGuard userspace) for device compatibility.
3. Single control-plane VPS hosts API+MySQL+Redis initially (small scale); split later.
4. UDP 51820 primary; TCP fallback added later.
5. No browsing/DNS logs; connection metadata minimized/aggregated.
6. Hetzner preferred for DE/US; KE provider validated at deploy time.
7. "Unlimited" not offered at launch.
8. Multi-hop/PrivateSphere/true multipath are post-MVP.
9. Real device + real VPS required for M3+ validation (cannot be fully validated on this phone-only environment).

## Next action (implementation start, per spec)

Begin **M1 (Repo scaffold)**: create `NEXORA/backend` (Node/Express modular monolith skeleton, health endpoint, env example, MySQL/Redis config, migration scaffolding) and `NEXORA/android` (Capacitor/React/Vite shell + Kotlin plugin interface stub) with no fake VPN behavior. This produces the working foundation to build M2/M3 on.
