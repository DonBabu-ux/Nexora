# ROUTESHIFT — SECURITY REQUIREMENTS

> **Capability:** RouteShift (hybrid, managed-first gateway routing)
> **Status:** requirements baseline for Phases 2–7. Items marked **[exists]**
> are implemented and evidenced in the current code; **[required]** items are
> gates that must hold before the associated phase ships. Nothing here
> authorizes weakening an existing control to make development easier.
> **Authority:** `PROJECT_BRIEF.md` §§7/9/17 (security/architecture/rules),
> `docs/GATEWAY_AGENT_CONTRACT.md`, `M3_8_GATEWAY_VALIDATION_REPORT.md`.

Requirement IDs are stable (`RS-SEC-nn`) so tests and reviews can cite them.

---

## 1. Non-negotiable invariants

| ID | Requirement | Evidence / gate |
|---|---|---|
| RS-SEC-01 | User internet traffic **never** transits the Node control plane. The backend manages identity, registry, and provisioning only. | **[exists]** Route separation in `backend/src/index.js` + gateway data plane; keep in every design review. |
| RS-SEC-02 | Client WireGuard private keys never leave the device; gateway private keys are generated on the gateway host and never transmitted or stored by the control plane. | **[exists]** Client inserts its key locally (`<CLIENT_PRIVATE_KEY_ON_DEVICE>` placeholder); peer payload validator rejects private-key fields (`FORBIDDEN_PEER_FIELD`). |
| RS-SEC-03 | No tunnel config is issued until the gateway agent confirms the peer (`ACTIVE` via ack or sync promotion). Timeouts/failures are descriptive errors, never fake success. | **[exists]** `connections.service.js` agent mode; `waitForAssignmentActive`; `PROVISIONING_TIMEOUT` / `GATEWAY_AGENT_UNAVAILABLE`. |
| RS-SEC-04 | The app reports only native, handshake-confirmed tunnel state. UI “connected” without a WireGuard handshake is a defect. | **[exists]** U-1 handshake gating on Android; **[required]** keep the gate through every RouteShift switch. |
| RS-SEC-05 | No fabricated locations, latency, loss, capacity, or connection states — in UI, API, or docs. Only deployed+verified gateways are offered. | **[required]** enforced by selection predicate (ownership doc §5.2) + Phase 7 measurement rules. |
| RS-SEC-06 | Secrets (agent credentials, enrolment tokens, JWT/reset secrets, signing passwords) are never logged, never in URLs, and stored only as hashes where the design allows. | **[exists]** credential hashes; **[required]** enrolment token hashes (Phase 4). |
| RS-SEC-07 | Control-plane/gateway compromise blast radius stays per-gateway: one credential opens one gateway's operations and nothing else. | **[exists]** credential-derived identity; **[required]** preserve through enrolment and multi-hop. |

## 2. Identity, devices, and sessions (M2 baseline — preserve)

| ID | Requirement | Evidence |
|---|---|---|
| RS-SEC-10 | Device registration requires a server-issued, single-use, per-user nonce; the client signs `nexora.device.register.v1:<userId>:<nonce>` with a dedicated Ed25519 key and sends only public material. | **[exists]** `devices.service.js` `issueNonce`/`consumeNonce`/`verifyPopSignature`; DB-backed nonce store with memory fallback. |
| RS-SEC-11 | A WireGuard public key may be actively registered to exactly one account; revoked keys are tombstoned and cannot re-register. | **[exists]** duplicate + revoked-key checks in `registerDevice`. |
| RS-SEC-12 | Connect requires: device owned by the caller, device active, and `clientPublicKey` exactly equals the registered active key. | **[exists]** `connections.service.js`, `geoshift.service.js` (`DEVICE_KEY_MISMATCH`). |
| RS-SEC-13 | Device revocation revokes bound sessions, deactivates keys, queues peer revocation on gateways, and blocks new connects. | **[exists]** `revokeDevice` transaction + `queueRevocationsForDevice`. |
| RS-SEC-14 | Bound sessions are re-checked (session live + device active) on every authenticated request and at refresh rotation. | **[exists]** `requireAuth`, `refreshSession` in `auth.service.js`/`middleware/auth.js`. |
| RS-SEC-15 | RouteShift ownership checks **bind to the same authenticated user** as the device: a private gateway is selectable only when `owner_user_id == session user` **and** the device belongs to that user. | **[required]** Phase 4; test cross-user attempts at API and service layers. |

## 3. Gateway-agent transport (M3 baseline — preserve)

| ID | Requirement | Evidence |
|---|---|---|
| RS-SEC-20 | Agents connect **outbound only** (pull model). No listening agent port, no SSH command path, no RPC executor is added for RouteShift features. | **[exists]** contract §1; agent loops in `gateway-agent/src/index.js`. |
| RS-SEC-21 | Every agent request is HMAC-SHA256-signed over `METHOD‖PATH‖TIMESTAMP‖NONCE‖sha256(rawBody)` with the per-gateway credential; identity derives from the verified credential, never from a body field. | **[exists]** `gatewaySigning.js`, `gatewayAgentAuth.js`. |
| RS-SEC-22 | Timestamps within ±300 s; nonces single-use with DB-backed replay rejection (`REPLAY_DETECTED`) across restarts/instances. | **[exists]** `gateway_request_nonces` unique insert. |
| RS-SEC-23 | Only two queued operation types (`PROVISION_PEER`, `REVOKE_PEER`) with strict payloads (44-char public key, one in-pool `/32`, own interface); private-key fields and unknown keys rejected. Agent re-validates before applying; `wg` via argv arrays, never a shell. | **[exists]** `gateway.validator.js`, agent peer service. |
| RS-SEC-24 | Credential secrets returned exactly once at creation, stored only as `sha256(secret)`; note the stored hash **is** the HMAC key material, so DB read access must be treated as credential-equivalent and audited. | **[exists]** documented in contract §2; **[required]** keep the warning in runbooks. |
| RS-SEC-25 | Unknown actual peers reported by sync are **never auto-deleted**; revoked-device assignments are never desired state. | **[exists]** `gatewaySync.service.js` planner. |
| RS-SEC-26 | Production agent traffic is TLS only. The current agent warns on cleartext configs; **[required]** enrolment (Phase 4) must refuse non-loopback HTTP outright, and managed deployments must use HTTPS. | **[exists-partial]** warning in `gateway-agent/src/config.js`; enrolment gate is Phase 4. |
| RS-SEC-27 | Least-privilege host execution: agent user may run only the scoped `sudo -n wg set wg0 peer …` rule; validation happens before invocation despite sudoers wildcards. Any broader privilege is a recorded, explicit decision. | **[exists]** runbook §7, `WG_USE_SUDO` driver tests. |

## 4. Ownership and private-gateway requirements (Phase 4 gates)

| ID | Requirement |
|---|---|
| RS-SEC-30 | A private gateway row in `pending_verification`, `suspended`, or `revoked` state is **never selectable**, listable to other users, or returned by recommendation. |
| RS-SEC-31 | Other users' private gateways return **404** on direct access (existence hiding); list/recommendation queries filter by `owner_user_id = caller` in SQL, not just in UI code. |
| RS-SEC-32 | Enrolment secrets: ≥32 random bytes, stored only as SHA-256 hash, TTL ≤30 min, single-use, revoked on rotation/deregistration; enrolment endpoint rate-limited per user/IP/gateway and returns generic failures (no token oracle). |
| RS-SEC-33 | Proof of control binds three facts in one exchange: knowledge of the enrolment secret, possession of the enrolment Ed25519 private key (signature), and the host's observed WireGuard public key matching the claim. Any mismatch aborts without consuming… consumption only on success-path verification steps explicitly defined in the enrolment service; failures are audit-logged. |
| RS-SEC-34 | “Verified” requires observed signed register + fresh heartbeat (`interfaceUp`) + matching sync — not merely a successful token exchange. |
| RS-SEC-35 | Changing a verified gateway's WireGuard public key, address pool, or endpoint forces re-verification (`pending_verification`) and credential review; display-name/location-claim edits do not. |
| RS-SEC-36 | Owner credential rotation never requires admin action for the owner's own private gateway, and revoking the last credential immediately removes selectability. Admins may revoke any credential; operators may suspend any private gateway. All transitions audit-logged (existing `auditLog`). |
| RS-SEC-37 | Deregistration/revocation queues `REVOKE_PEER` for all non-terminal assignments on that gateway and revokes credentials/enrolments. Docs/UI must state that already-established tunnels end when the agent removes peers — the control plane cannot remotely kill a live tunnel it does not carry. |
| RS-SEC-38 | Precondition fixes ship **before** private UI: `/servers/assign` validates eligibility+ownership (or operator-only), `/servers/recommended` uses the connect eligibility predicate, and one shared selection predicate serves list/recommend/connect/GeoShift. |

## 5. Gateway host and network requirements

| ID | Requirement | Evidence |
|---|---|---|
| RS-SEC-40 | Gateway firewall default-drop; inbound only WireGuard UDP (configured port) + operator SSH; agent needs no inbound ports. | **[exists]** runbook §3 nftables. |
| RS-SEC-41 | DNS for clients resolves at the gateway with query logging **off**; no browsing/DNS history tables are introduced by RouteShift (health = aggregates only). | **[exists]** Unbound config; schema review gate per phase. |
| RS-SEC-42 | IPv6 policy is explicit per gateway (routed NAT66 or blocked) and recorded; `::/0` in client config without gateway IPv6 handling is a launch blocker. | **[exists-required]** flagged in runbook §3 and M3.8. |
| RS-SEC-43 | Gateway private key generated on-host (0600), peers applied live via `wg set`, nothing persisted into `wg0.conf` at runtime; reboot starts clean and sync re-provisions desired peers. | **[exists]** runbook §4. |
| RS-SEC-44 | Exit selection (Phase 5) must keep DNS on the same exit as traffic and prove egress IP per exit on hardware. Geo-IP labels are approximate and must be phrased as such. | **[required]** Phase 5 gates. |
| RS-SEC-45 | The product must never claim a remote exit hides the user's local ISP metadata (endpoint address/timing/volume remain observable locally). | **[required]** copy/docs review each phase. |

## 6. Multi-hop requirements (Phase 6 gates — designs only today)

| ID | Requirement |
|---|---|
| RS-SEC-50 | Entry and exit are distinct roles with independent policies; per-hop WireGuard keys are generated on each gateway and never issued by the control plane. |
| RS-SEC-51 | Gateway-to-gateway links are mutually authenticated (mTLS or agent-issued credentials bound to gateway IDs); no shared static secrets in config files, no inbound SSH/RPC shortcut. |
| RS-SEC-52 | Loop protection (hop id + TTL), correct DNS (exit only), and fail-closed behaviour on link loss: loss of the exit link must not fall back to cleartext egress at the entry. |
| RS-SEC-53 | Route changes preserve the device→entry tunnel; only the entry→exit leg changes. Prove no cleartext window with capture on hardware before enabling by default. Default remains single-hop. |

## 7. Intelligent-routing requirements (Phase 7 gates)

| ID | Requirement |
|---|---|
| RS-SEC-60 | Scores consume only stored, timestamped samples (health heartbeats, sync outcomes, provision results, connection aggregates). Agent-reported metrics are accepted only over the signed agent channel for that gateway's own ID. |
| RS-SEC-61 | Stale samples decay/lose eligibility (heartbeat freshness already gates connect at ≤120 s by default); a gateway with no fresh samples is unselectable for automatic routing regardless of score. |
| RS-SEC-62 | Every automatic switch records reason codes + score breakdown in audit/session records; users can pin a gateway to opt out. No unexplained automatic behaviour. |
| RS-SEC-63 | Failover follows make-before-break or the current revoke-first honesty property — never issue a new config before the new peer is ACTIVE, and never claim protection during a gap. Hardware packet evidence required. |
| RS-SEC-64 | “Latency” shown anywhere traces to a stored sample (value + age). Static `capacity_score` may remain an operator hint but must not be presented as measured latency or health. |
| RS-SEC-65 | Transport obfuscation, if ever proposed, requires a separate security review and threat-model update. It is out of scope until then. |

## 8. Platform, privacy, and operations requirements

| ID | Requirement | Evidence |
|---|---|---|
| RS-SEC-70 | Roles are enforced server-side (`user < support < operator < admin`); credential creation stays admin-only for managed gateways, ownership checks supplement (not replace) role checks for private ones. | **[exists]** `middleware/admin.js`, gateways routes. |
| RS-SEC-71 | Rate limiting stays in front of auth, server catalogue, enrolment, and admin surfaces; agent polling limits are tuned per-gateway at the proxy (carried-forward A-5). | **[exists-partial]** existing limiters; enrolment limiter is **[required]** Phase 4. |
| RS-SEC-72 | Audit logs cover credential lifecycle, gateway ownership transitions, enrolment outcomes, suspensions/revocations, and automatic switches — with actor, target, and reason; never secrets/tokens/signatures/payloads. | **[exists-partial]** credential + device-revocation audits; extend per phase. |
| RS-SEC-73 | Data minimization: no destination/DNS history; gateway metadata limited to registry/health/assignment state; health-sample retention is defined and purged (define TTL in Phase 4/7 migrations). | **[exists]** schema posture; retention **[required]**. |
| RS-SEC-74 | Backups (MySQL, gateway config inventory) are tested restores, not just dumps; credential hashes in backups are treated as live credential material. | **[required-op]** operator runbook discipline. |
| RS-SEC-75 | Production config fails closed: `NODE_ENV=production` rejects placeholder JWT/DB secrets (`assertSafeConfig`); the bundled test signing keystore must be replaced before real distribution. | **[exists]** `env.js`; keystore rotation is an operator release gate. |
| RS-SEC-76 | Every phase ships tests: unit (validators, predicate, scoring), mocked integration (provision/revoke/reconcile), and — for anything claiming real-device behaviour — recorded hardware evidence. “Tests pass” never substitutes for the missing physical tunnel proof. | **[exists]** current suites; per-phase gates in roadmap. |

## 9. Known carried-forward gaps (accepted, tracked, not hidden)

From `M3_8_GATEWAY_VALIDATION_REPORT.md` and the agent contract checklist:

1. Physical gateway + Android validation outstanding (M3.8 B-1…B-3) — blocks operational claims.
2. Credential hash doubles as HMAC key material (RS-SEC-24) — DB compromise ≈ gateway credential compromise; rotation limits exposure.
3. Agent endpoints share the global rate limiter (A-5) — per-gateway proxy limits in deployment.
4. Registration nonces have an in-memory fallback if the DB is unavailable (single-instance degradation) — DB store is primary.
5. Kill-switch/leak enforcement beyond the system “Block connections without VPN” guidance is M4 work — do not claim leak protection until measured on hardware.
6. Template provisioning mode (`GATEWAY_PROVISIONING_MODE=template`) is a migration/dev aid that skips agent confirmation — forbidden in production.

Any RouteShift release note, UI string, or store listing must be checkable
against this section before publication.
