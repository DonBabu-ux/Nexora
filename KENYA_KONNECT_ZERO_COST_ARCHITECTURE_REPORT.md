# KENYA KONNECT — ZERO-COST INFRASTRUCTURE ARCHITECTURE REPORT

**Status:** Architecture and migration plan only (no destructive migration performed).  
**Date:** 2026-12-14  
**Scope:** Repo-grounded audit + target zero-cost/Spark-compatible design for Kenya Konnect (NEXORA codebase).  
**Non-negotiable constraints honored in this plan:** no Render, no paid VPS, no Oracle Cloud dependency, no Vercel dependency, no mandatory billing account, no extra software install for ordinary APK users, Firebase Spark-compatible target, preserve existing React Native Android app, preserve existing WireGuard implementation, preserve existing device proof-of-possession security, never simulate VPN connectivity or gateway availability.

---

## 1. Phase 1 — Architecture audit (repo-grounded)

### 1.1 Current shape (actual)
- **Android app:** React Native 0.74.5 (`frontend/`, package `nexora-frontend`, RN component/app name `NexoraMobile`). Android applicationId/namespace **`com.nexora.app`** (frozen). Native VPN bridge module name **`NexoraVpn`** (`frontend/src/lib/vpn.ts` -> `VpnModule.kt`) backed by Android `VpnService` / WireGuard (`com.wireguard.android:tunnel`, `com.nexora.vpn.*`).
- **Control plane:** Node/Express modular monolith (`backend/`, package `nexora-control-plane`) + MySQL (`mysql2`) + optional Redis env (declared but not used in inspected source) + Docker Compose (`docker-compose.yml`). API mounted under `/api/v1/*` (`backend/src/routes/index.js`). Auth is custom JWT access + rotating refresh tokens (`auth.service.js`, `tokens.js`).
- **Gateway agent:** separate trusted Node process (`gateway-agent/`, package `nexora-gateway-agent`) that registers/heartbeats/syncs and pulls/applies signed WireGuard peer operations from control plane (`POST/GET /api/v1/gateway-agent/v1/*`). Outbound-only/pull model; HMAC-signed; nonce replay protection.
- **Data plane:** WireGuard tunnel device -> gateway host. Control plane never carries VPN traffic (documented in code/compose/README).
- **CI release:** `.github/workflows/build-release-apk.yml` builds/tests/publishes rolling release `latest` -> `NEXORA.apk` (GitHub Releases). No Render/Vercel deployment workflow in repo.

### 1.2 Render dependencies (must be removed after verified replacement)
Actual references found by source scan (`render.com` / `nexora-control-plane` / `onrender`):
- `frontend/src/lib/config.ts` — **runtime default API base URL**: `https://nexora-control-plane.onrender.com` (injected override supported via `global.__KENYA_KONNECT_API_BASE_URL__`).
- `backend/src/routes/health.routes.js` — service name string `nexora-control-plane`.
- `backend/src/routes/monitoring.routes.js` — service name string `nexora-control-plane`.
- Docs/reports mentioning the URL/host (historical): `KENYA_KONNECT_AUTH_WELCOME_REPORT.md`, `KENYA_KONNECT_REBRANDING_REPORT.md`, `docs/legal/PRIVACY_POLICY.md` (states “current configured endpoint: Render-hosted control plane”), other reports. These should be retained but marked retired/historical once migrated.
- No Render IaC (`render.yaml`) found in repo. No runtime dependency on Render SDK.

### 1.3 Backend API dependencies (current frontend -> control plane)
Frontend uses `frontend/src/lib/api.ts` (`BASE_URL` from config, Bearer access token, one-shot refresh on 401 via `POST /api/v1/auth/refresh`).
- Auth: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`.
- Devices: `POST /api/v1/devices/nonce` (auth), `POST /api/v1/devices` (auth, PoP), `GET /api/v1/devices`, `POST /api/v1/devices/:deviceId/revoke`.
- VPN sessions/gateways: `POST /api/v1/connections/connect` (auth, issues WireGuard config template after server-side provisioning), `POST /api/v1/connections/disconnect`, `GET /api/v1/connections/history`, `GET /api/v1/servers/locations|recommended|/`, server assign/release/health (admin/operator for health mutation).
- Gateways/ownership: `/api/v1/gateways/private/*`, exits, links (`backend/src/routes/gatewayOwnership.routes.js`).
- Legal: `GET /api/v1/legal/documents`, `GET /api/v1/legal/:slug`, `POST /api/v1/legal/acceptances` (auth), `GET /api/v1/legal/acceptances/me` (auth).
- Network/security/usage/privacy/geoshift/subscriptions/payments/monitoring/admin routes also exist (see `backend/src/routes/index.js`). Many are control-plane/DB-backed.

### 1.4 Authentication endpoints (actual)
- `POST /api/v1/auth/register` — `{email,password,name?}`; creates user (Argon2id hash), no session issuance.
- `POST /api/v1/auth/login` — `{email,password,deviceId?}`; verifies hash (Argon2id or legacy bcrypt record support), creates `user_sessions` row, returns `{accessToken, refreshToken, session, user}`.
- `POST /api/v1/auth/refresh` — rotates refresh token hash (DB-backed), enforces session/device active.
- `POST /api/v1/auth/logout` — revokes by refresh token or authenticated session.
- `GET /api/v1/auth/me` — bearer + DB session/device-active check.
- **Not present:** password reset, email verification, Google/Firebase token verification, guest server session, account linking.

### 1.5 MySQL-dependent features (actual)
All persistent control-plane state is MySQL (migrations `0001`-`0014`): users/sessions/devices/device_public_keys/registration_nonces; server locations/servers/health; connection sessions; security audit logs; gateway agent credentials/operations/peer assignments/request nonces/sync/heartbeats; RouteShift gateway ownership/exits/multihop links; legal acceptances (+ password_reset_tokens table exists in 0014 but no flow); plans/subscriptions/payments/billing/webhooks/admin/monitoring/usage/privacy tables (per migrations/routes present). `docker-compose.yml` also provisions Redis but inspected backend source does not use Redis.

### 1.6 Existing device registration (actual, must be preserved)
- Client (`frontend/src/features/devices/deviceRegistration.ts`): generates WireGuard keypair via native module (private key stays on device), generates Ed25519 PoP keypair (tweetnacl) locally; stores secrets in Android Keystore-backed native store when available (`secureSet/secureGet` via `VpnModule`, with legacy AsyncStorage migration). Registers with `POST /api/v1/devices/nonce` then `POST /api/v1/devices` sending `{deviceLabel, platform, publicKey, keyVersion, popPublicKey, nonce, signature}`. Signature is over `nexora.device.register.v1:<userId>:<nonce>`.
- Server (`backend/src/services/devices.service.js`): issues single-use DB nonce (hashed, TTL) bound to authenticated user; verifies Ed25519 signature; enforces one-active-key-per-account and tombstones revoked keys; stores only public keys/pop public key; revocation revokes device+sessions and queues gateway peer revocations.
- **Security property to preserve:** private keys never leave device; server stores only public material; nonce single-use and user-bound.

### 1.7 Existing gateway provisioning (actual, must be preserved)
- Control plane creates durable `gateway_peer_assignments` + `gateway_operations` (`PROVISION_PEER`/`REVOKE_PEER`) in MySQL (`gatewayProvisioning.service.js`, migration 0008). Allocation is transactional with unique slots and bounded retry.
- Agent pulls next op (`GET /operations/next`), applies via fixed-arg WireGuard driver, ACKs (`POST /operations/:id/ack`); idempotent; replay-protected signed transport.
- Connection flow (`connections.service.js`) verifies device ownership + registered key match, selects eligible gateway, creates/reuses assignment, waits for ACTIVE (poll/timeout), returns WireGuard config template containing server pubkey/endpoint/tunnel address/DNS; **never returns or accepts client private key**.
- Revocation/device revoke queues revocations durably; provisioning sweep requeues timeouts safely (no “REVOKED” without agent confirmation).

### 1.8 Gateway-agent architecture (actual)
- `gateway-agent/src/index.js`: load config, optional one-time enrolment, register, heartbeat loop, sync loop, operation poll/apply/ack loop. Outbound only.
- `gateway-agent/src/config.js` env: `CONTROL_PLANE_URL`, `GATEWAY_ID`, `GATEWAY_SECRET` (or `ENROLLMENT_SECRET` for bootstrap), `WG_INTERFACE`, `WG_LINK_INTERFACE`, `MOCK_WG`, `WG_USE_SUDO`, `AGENT_VERSION`, `POLL_INTERVAL_MS`, `HEARTBEAT_INTERVAL_MS`, `SYNC_INTERVAL_MS`, `REQUEST_TIMEOUT_MS`, `ADDRESS_POOL_CIDR`, `GATEWAY_EXITS_JSON`, `NEXORA_AGENT_ENV_FILE`/`AGENT_ENROLLMENT_KEY_FILE`.
- `gateway-agent/src/signing.js` / `controlPlane.js` / server `gatewayAgentAuth.js` + `gatewaySigning.js`: canonical `METHOD\nPATH\nTIMESTAMP\nNONCE\nsha256(rawBody)` HMAC-SHA256 with key = `sha256_hex(secret)`; headers `x-nexora-gateway-id/timestamp/nonce/signature/contract-version`; server verifies against active credential hash for gateway and records nonce hash (unique) for replay protection.
- Contract doc: `docs/GATEWAY_AGENT_CONTRACT.md`.

### 1.9 Legal acceptance (actual)
- Docs served by backend from `docs/legal/*.md` (`/api/v1/legal/*`). Mobile `LegalScreen` fetches/renders markdown natively.
- Append-only DB records in `legal_document_acceptances` (migration 0014) via auth endpoint `/api/v1/legal/acceptances`; frontend signup records Terms accepted + Privacy acknowledged after real authenticated session (best-effort, honest on failure).
- Drafts contain placeholders and require advocate review; no certification/compliance claimed.

### 1.10 Existing native WireGuard bridge (actual)
- `frontend/android/app/src/main/java/com/nexora/vpn/VpnModule.kt` (React module `NexoraVpn`): `generateKeyPair()` (WireGuard keypair), `prepare/connect/disconnect/getStatus/openVpnSettings`, Keystore-backed `secureSet/secureGet/secureDelete` (AndroidKeyStore AES-GCM). Starts `NexoraVpnService` foreground service.
- `service/NexoraVpnService.kt`: builds WireGuard `Config`, uses GoBackend, manages notification/foreground state, Android 14 foreground-service typed permission handling, MTU 1280, DNS from config, reconnect hardening, live counters/handshake epoch. No private key leaves device.
- Manifest declares `android.permission.INTERNET` and `BIND_VPN_SERVICE` (VpnService). `minSdk 24`, `target/compile 35`.

### 1.11 Existing Firebase configuration (actual)
- File present: `frontend/android/app/google-services.json` (added in a prior commit). **Not active / mismatched:** `project_id` `test-project-820f4`, `package_name` **`com.kkonnect.app`** (does NOT match app `com.nexora.app`), `oauth_client` empty, `api_key` present in file (Firebase Android API key; not a server secret but should be treated as project config). No `google-services` Gradle plugin applied in `android/build.gradle` or `app/build.gradle`; no Firebase/Google Sign-In RN SDK in `frontend/package.json`.
- **Conclusion:** Firebase is NOT wired end-to-end. Google sign-in cannot be considered implemented.

### 1.12 Existing secrets / environment variables (NAMES ONLY — no values)
**Backend (`backend/src/config/env.js`, `payments.js`, code refs):**
- `NODE_ENV`, `PORT`, `HOST`
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `REDIS_URL` (declared; unused in inspected source)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL_SECONDS`, `JWT_REFRESH_TTL_DAYS`
- `CORS_ORIGINS`
- `GATEWAY_PROVISIONING_MODE`, `GATEWAY_PROVISION_TIMEOUT_MS`, `GATEWAY_PROVISION_POLL_MS`, `GATEWAY_HEARTBEAT_MAX_AGE_SECONDS`, `GATEWAY_OPERATION_TTL_SECONDS`, `GATEWAY_DISPATCH_TIMEOUT_MS`, `GATEWAY_MAX_ATTEMPTS`, `GATEWAY_PROVISIONING_JOB_ENABLED`, `GATEWAY_PROVISIONING_JOB_INTERVAL_MS`
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `PAYSTACK_CURRENCY`, `PAYSTACK_BASE_URL`, `PAYSTACK_CALLBACK_URL`, `NEXORA_PUBLIC_BASE_URL`
- `GOOGLE_WEB_CLIENT_ID` / Firebase-related names: **none found in backend source** (Google auth not implemented).

**Gateway agent (`gateway-agent/src/config.js`):**
- `NEXORA_AGENT_ENV_FILE`, `CONTROL_PLANE_URL`, `GATEWAY_ID`, `GATEWAY_SECRET`, `ENROLLMENT_SECRET`, `WG_INTERFACE`, `WG_LINK_INTERFACE`, `MOCK_WG`, `WG_USE_SUDO`, `ADDRESS_POOL_CIDR`, `GATEWAY_EXITS_JSON`, `AGENT_ENROLLMENT_KEY_FILE`, `POLL_INTERVAL_MS`, `HEARTBEAT_INTERVAL_MS`, `SYNC_INTERVAL_MS`, `REQUEST_TIMEOUT_MS`, `AGENT_VERSION`.

**Frontend/build/CI (names):** `__KENYA_KONNECT_API_BASE_URL__` (bundle-time global), `NEXORA_RELEASE_STORE_FILE`, `NEXORA_RELEASE_STORE_PASSWORD`, `NEXORA_RELEASE_KEY_ALIAS`, `NEXORA_RELEASE_KEY_PASSWORD` (Android signing), GitHub Actions secrets referenced by workflow name pattern (`ANDROID_KEYSTORE_BASE64` etc. per workflow conventions) — **values not inspected/printed**.

**Firebase config file:** contains `project_number`, `project_id`, `storage_bucket`, `mobilesdk_app_id`, `package_name`, `api_key` entries (project config; no service-account private key). Treat as sensitive project config; do not commit mismatched/wrong-package config as active.

### 1.13 What can safely move to Firebase client SDKs vs what requires trusted server-side execution
**Can move to Firebase client SDKs (Spark-compatible) with strict rules + App Check where supported:**
- Identity/authentication UX and token issuance: email/password, Google Sign-In, password reset email, email verification, anonymous guest auth, account linking, session persistence, logout (Firebase Auth client SDK). *But privileged backend decisions must still verify Firebase ID tokens server-side.*
- User-owned profile/preferences documents (Firestore) where the user is the owner and rules enforce `request.auth.uid == userId`.
- Public read-only gateway directory / health snapshots *only if written by trusted authority* (clients read; clients cannot authoritatively write health/credentials).
- Legal document version metadata and a user’s own acceptance/acknowledgement records (Firestore) if rules restrict to the authenticated user and append-only semantics are enforced via rules/structure.
- Connection metadata that is non-authoritative and user-owned (e.g., local/UI history) can remain on-device; server-side metadata only if a trusted component writes it.

**Requires trusted server-side execution (cannot be safely done by untrusted client / cannot be replaced by Firebase Spark alone):**
- WireGuard peer provisioning/revocation on gateways (gateway agent applies `wg` operations) — requires trusted gateway-host component.
- Gateway credential issuance/verification, HMAC signing secret custody, enrolment secret exchange, nonce replay protection for gateway-agent protocol.
- Durable provisioning queue/state transitions (`PENDING/PROVISIONING/ACTIVE/REVOKING/FAILED/REVOKED`) and idempotent ACK handling.
- Gateway registration/ownership verification decisions, heartbeat trust, sync/repair decisions, exit/link management that affects routing.
- Any operation that must not be forgeable by a modified client: assigning peers, issuing tunnel config, marking gateway healthy/trusted, admin/operator actions, payment/webhook verification.
- Firebase Admin privileged operations (if ever used) — **must never be in APK**.
- Enforcing “only real/registered/healthy gateways shown” as a trust boundary (client can filter UI, but authoritative source must be trusted).

---

## 2. Phase 2 — Firebase Identity (target plan; NOT implemented)

### 2.1 Preconditions (must be satisfied before any auth migration)
1. Use existing Firebase project only if its Android app registration matches **`com.nexora.app`**. The currently committed `google-services.json` is for `com.kkonnect.app` with empty `oauth_client` — **it must be replaced** with a correct `com.nexora.app` config (and correct OAuth client/SHA-1/SHA-256 for Google sign-in) before Firebase Auth is wired.
2. Add Firebase Android config/plugin + RN Firebase/Auth (or supported Firebase Auth SDK) in a minimal, audited way; keep app ID unchanged.
3. Do **not** break working legacy auth until Firebase path is validated end-to-end on device.

### 2.2 Target identity design (Spark-compatible)
- **Identity provider:** Firebase Authentication.
- **Supported flows:** email/password register+login, Google Sign-In, password reset (Firebase email action), email verification, anonymous guest auth, guest-to-permanent account linking, session persistence, secure logout.
- **App behavior:** use Firebase client SDK for sign-in/session lifecycle only. Obtain Firebase ID token for privileged calls; **never trust frontend-supplied user IDs**.
- **Backend/trusted verification:** every privileged operation must verify Firebase ID token (signature, issuer, audience/project, expiry, subject uid) using trusted server-side verification. Map `uid` to internal user record; do not accept raw `userId` from client payload for authorization.
- **Guest mode:** anonymous Firebase auth can provide a real guest identity without custom password. Guest-to-permanent linking uses Firebase linking (anon -> email/Google) so identity continuity is preserved. Privileged VPN provisioning must still require server-side policy checks (device binding, abuse limits) — guest VPN entitlement must not be “local only = trusted”.
- **No fake fallback:** if Firebase is not configured/mismatched, app must show honest unavailable/not-configured state (current Google button is already hidden when not configured; keep this rule).

### 2.3 Migration safety
- Dual-run/feature-flag period: keep existing backend auth endpoints working while adding Firebase-token verification path; migrate users deliberately (no silent destructive cutover).
- Do not store Firebase Admin credentials in APK. No Cloud Functions required for client-side Firebase Auth itself; token verification needs a trusted verifier component (see Phase 4/7).

---

## 3. Phase 3 — Firestore data model & security (target plan; NOT implemented)

### 3.1 Spark-compatible principle
Use Firestore only for data that fits Spark quotas and does not require trusted compute. No Cloud Functions, no paid Google Cloud dependencies, no App Engine/Cloud Run requirement introduced by this plan.

### 3.2 Proposed collections (minimal)
- `users/{uid}` — profile (display name, email mirror if needed, plan tier *display-only unless trusted-set*, createdAt). Owner-readable; owner-writable only for allowed profile fields.
- `userPreferences/{uid}` — theme/notifications/UI prefs. Owner read/write.
- `devices/{deviceId}` — **public identity metadata only**: owner uid, device label/platform, WireGuard public key (public), PoP public key (public), status, createdAt, lastSeenAt. Owner read; create/update tightly constrained; no private keys ever. Server/trusted component sets authoritative status/revocation where needed.
- `publicGateways/{gatewayId}` — public directory fields only (display label, country/city/ownership type, capability flags, status snapshot). **Read-only to clients.**
- `gatewayHealth/{gatewayId}` — health snapshot (latency/capacity/lastSeen/status) written only by trusted gateway/control component. **Read-only to clients.**
- `legalDocuments/{docId}` — versioned metadata/content pointers (terms/privacy/aup/security notice, version, effectiveDate, draft flag). Public read (or authed read); client write denied.
- `legalAcceptances/{uid}/items/{acceptanceId}` — append-only acceptance/acknowledgement records (doc key/version/action/timestamp/appVersion/locale). Owner create/read; no update/delete by client.
- `connectionMetadata/{uid}/sessions/{sessionId}` — *only if genuinely required* and non-sensitive (timestamps, gateway id, status/result). Prefer on-device history; if stored, owner read/create minimal, no traffic/destination data.

### 3.3 Explicitly forbidden client writes
Clients must NEVER write: trusted gateway health authority fields, gateway credentials/secrets, provisioning acknowledgements, other users’ device records, admin/operator roles/permissions, server-side security decisions, peer assignment state, payment verification state.

### 3.4 Firestore rules model (to implement when migrating)
- Default deny.
- `request.auth != null` required for user-owned paths; `request.auth.uid == uid` for profile/preferences/acceptances/connection metadata.
- Device docs: create allowed only for authenticated owner with schema-validated public-key fields; immutable fields enforced; no cross-user access.
- Public gateway/legal docs: `allow read` (as appropriate), `allow write: if false` for clients.
- Admin fields/roles: never client-writable; no “isAdmin” boolean trusted from client document.
- Validate types/sizes/allowed keys; reject unknown fields.
- Enforce append-only acceptances by disallowing update/delete.
- Use Firebase App Check where supported (Play Integrity/DeviceCheck as available) for Firestore/Auth-backed calls; do not make App Check the only security boundary.

### 3.5 Data minimization / Spark limits
- No browsing/DNS/destination history. No payload content. No private keys.
- Keep docs small; avoid high-frequency heartbeat writes to Firestore from many gateways (quota risk). Health snapshots should be low-rate and trusted-written.

### 3.6 What CANNOT move to Firestore safely
Gateway credential secrets, HMAC secrets, WireGuard private keys, provisioning queues/acks requiring trusted transitions, authoritative gateway liveness used for tunnel issuance, and any secret that would enable arbitrary peer creation.

---

## 4. Phase 4 — Trusted gateway operations (target plan)

### 4.1 Components that remain trusted server-side
- **Gateway agent (on gateway host)** — remains trusted. Applies WireGuard changes locally via fixed operations; holds gateway credential/enrolment material locally; never exposes secrets to APK.
- **Trusted control component for provisioning/auth verification** — required for durable peer assignment, operation queue, token verification, and secure agent coordination (details below).

### 4.2 Security invariants to preserve (non-negotiable)
- HMAC authentication for agent/control messages.
- Replay protection (timestamp freshness + single-use nonce).
- Device proof-of-possession (Ed25519 signature over server-issued user-bound nonce; only public keys stored).
- Peer ownership binding (device/user/key/gateway/assignment checked server-side).
- Revocation removes/queues peer removal and invalidates sessions/devices.
- Idempotent acknowledgements.
- Durable provisioning state (DB/durable store) — **never in-memory-only queue**.
- Recovery after agent restart (agent re-registers/syncs/pulls; server requeues/repairs).

### 4.3 Zero-cost constraint reality (critical)
The existing design needs a **trusted, always-available component** reachable by:
1. Mobile clients (to verify Firebase ID token / authorize device / request tunnel provisioning / receive config template), and
2. Gateway agents (to poll signed operations / ack / heartbeat), unless replaced by an equally trusted pull channel.

Firebase Spark alone provides Auth/Firestore/Storage/Hosting client capabilities, but **no Cloud Functions / no paid backend compute**. Firestore cannot safely replace the gateway-agent HMAC operation protocol or execute WireGuard provisioning. Also, putting Firebase Admin credentials or gateway secrets in the APK is forbidden.

**Therefore:** without an always-on trusted component (or a user-operated trusted component that is online when needed), end-to-end remote provisioning equivalent to the current control plane **cannot be implemented honestly on Firebase-only Spark**. This plan does **not** fake it.

### 4.4 Viable zero-cost patterns (must be chosen explicitly)

**Option A (recommended for “no extra software for ordinary APK users”, lowest infra cost): Firebase Auth/Firestore for identity + user data; keep a trusted provisioning control component, but move it off Render to a zero-cost host YOU control (self-hosted) — NOT a paid VPS / not Oracle / not Vercel.**
- Runs on an explicitly authorised, always-on device/network you own (e.g., same class as the gateway host / home server) with a free tunnel or static ingress you already control. *This is still an always-on trusted component; it is $0 only if you already own the hardware/power/network.*
- Responsibilities: verify Firebase ID tokens, enforce device PoP/ownership, issue durable provisioning operations, expose gateway-agent signed endpoints, serve legal/metadata APIs.
- APK users install nothing extra.
- Risk/cost honesty: hardware/power/ISP are real costs/constraints; availability depends on that device.

**Option B (Firebase-only client data, no always-on backend) — NOT sufficient for current remote provisioning model:**
- Possible for: Auth, local/on-device key storage, local history, static legal docs, Firestore profile/preferences/acceptance records.
- Not possible without trusted component: remote dynamic peer provisioning/revocation, authoritative gateway selection/health, secure tunnel config issuance bound to server-side checks.
- Could only support a *pre-provisioned/static* manual config flow (user imports config) — but that breaks the product’s “real gateway provisioning” model and would be a major product change; not adopted silently.

**Option C (user-owned gateway doubles as trusted control component) — limited:**
- Works only for that owner’s own gateway and only when their device is online/reachable; not a general multi-user control plane. Not acceptable as hidden substitute for global service.

### 4.5 Recommended target (honest)
- **Phase now:** keep existing backend + gateway-agent architecture intact. 
- **Next implementation milestone:** migrate identity/profile/legal-acceptance to Firebase Auth/Firestore (client + rules) while retaining the existing Node control plane as the trusted provisioning/verifier component, but host it on a zero-cost self-owned always-on device (off Render) with HTTPS and durable MySQL/SQLite (migration detail required). 
- **Gateway agent protocol:** unchanged (HMAC + nonce + durable queue + idempotent ACK). Agent authenticates to the trusted control component, not directly to Firestore with admin rights.

### 4.6 How gateway agents authenticate without Render/Vercel (if backend is self-hosted)
- Keep current `CONTROL_PLANE_URL` pointing to the new trusted control component URL (self-hosted, HTTPS).
- Keep `GATEWAY_SECRET` / enrolment flow unchanged.
- No Firebase Admin SDK in agent required; no Firebase Admin creds in APK. Agent continues signed pull model.

---

## 5. Phase 5 — Zero-cost gateway availability (design only; no deployment)

### 5.1 First gateway candidate: explicitly authorised internet-connected device
Only deploy on a device you own/administer and explicitly authorise. Do not deploy or configure without permission.

### 5.2 Feasibility checklist (must pass before claiming a gateway)
- **Public reachability:** UDP port for WireGuard reachable from internet (port forward/public IP) or a zero-cost ingress that preserves UDP/WG viability; otherwise not viable.
- **CGNAT:** if ISP uses CGNAT, inbound WG is usually not reachable. Do not claim gateway available.
- **Upload capacity:** measure real uplink; VPN exit is upload-bound. Document limits.
- **ISP restrictions:** check UDP blocking, TOS, port filtering.
- **Power reliability:** UPS/battery/auto-restart; outage = gateway unavailable.
- **Firewall/NAT:** deterministic port mapping, host firewall rules, least exposure.
- **WireGuard support:** kernel/module/userspace support; secure key storage; time sync.
- **DNS handling:** define resolver (trusted resolver) and leak behavior; no fake “protected” claim.
- **Security:** patched OS, SSH keys only (if used), no inbound agent RPC, minimal services, audit logs.

### 5.3 Constraints
- Do not advertise imaginary countries/locations. Gateway location must be truthful (actual host location/ISP).
- Do not assume community gateways are trustworthy. Private/community gateways require owner verification, least privilege, and can be suspended/revoked.
- Single-device home gateway = single point of failure; not “global network”.

---

## 6. Phase 6 — Remove Render (plan only; do NOT execute before replacement verified)

### 6.1 Removal checklist (after verified replacement)
- Replace `frontend/src/lib/config.ts` default `API_BASE_URL` with the new trusted control endpoint (or Firebase-backed endpoint only where truly applicable). Keep bundle-time override for dev.
- Update `backend/src/routes/health.routes.js` and `monitoring.routes.js` service identifiers (cosmetic) if desired.
- Update docs/legal/privacy/terms references that name Render as current hosting **only after** actual migration; keep historical reports but mark Render as retired.
- Search/remove: `render.com`, `nexora-control-plane.onrender.com`, `onrender` (code + active docs). Preserve historical audit trails in reports by annotation, not silent deletion.
- Ensure no hidden fallback to Render in app, scripts, CI, or env examples.
- Verify mobile login/register/connect/gateway-agent flows against new endpoint before deleting Render service.

### 6.2 Not to do now
- No Render removal performed.
- No backend deleted.
- No MySQL data destroyed.
- No DNS/endpoint cutover performed.

---

## 7. Phase 7 — Security risks / exact limitations / status

### 7.1 Security risks
- **Firebase config mismatch (current):** committed `google-services.json` targets `com.kkonnect.app` and has empty OAuth client — wrong-package config could break/misroute auth; must be replaced before use.
- **API key exposure:** Firebase client API key is present in config file (normal for mobile Firebase) but must be protected via Firebase rules + App Check + auth; do not treat as server secret.
- **No server-side Firebase token verification yet:** backend currently verifies its own JWTs only; accepting Firebase identity without trusted verification would be insecure.
- **Client-writable Firestore risk:** naive rules would allow privilege escalation/fake health/acceptance tampering. Rules must be strict.
- **Gateway trust:** self-hosted/community gateways can inspect/modify traffic; do not claim trustworthiness.
- **Control-plane availability:** self-hosted zero-cost node depends on power/ISP/CGNAT; downtime breaks provisioning/login unless cached/offline behavior is designed honestly.
- **No paid always-on compute constraint:** blocks a clean serverless trusted backend on Spark; any fake “Firebase-only VPN provisioning” would be unsafe.

### 7.2 Actual implementation status (this pass)
- **Implemented now:** this report only. No code migration to Firebase/Auth/Firestore performed. No Render removal. No backend/MySQL deletion. No auth cutover.
- **Already implemented (existing, preserved):** RN Android app, WireGuard native bridge/service, PoP device registration, gateway-agent HMAC/replay-protected protocol, durable provisioning queue/sweep, legal docs + legal acceptance endpoints/migration (uncommitted local changes in working tree), CI release workflow.
- **Not implemented:** Firebase Auth wiring, Firestore schema/rules/App Check, Firebase ID token verification on trusted component, password reset/email verification flows, real Google sign-in end-to-end, Render decommission, zero-cost self-hosted control-plane deployment.

### 7.3 Exact limitations (blocking / honesty)
1. **Cannot implement full zero-cost remote provisioning with Firebase Spark alone.** A trusted always-on component is still required for Firebase token verification, durable gateway provisioning, HMAC gateway-agent coordination, and secure tunnel issuance. Firebase is not a VPN gateway.
2. **Google sign-in blocked** until correct `com.nexora.app` Firebase app config + OAuth client/SHA values are provided and SDK/plugin/backend verification are wired.
3. **Password reset / email verification** not live (no provider flow wired); Firebase Auth can provide this once properly integrated.
4. **Control plane currently suspended on Render (503)**; live end-to-end auth/provisioning cannot be validated from this environment.
5. **No physical Android device / real gateway / adb** available here; no real tunnel handshake/exit-IP/DNS/IPv6/disconnect evidence.
6. **Legal drafts are not advocate-reviewed** and contain placeholders; no compliance/certification/no-logs claims.
7. **Redis declared but unused**; removing it is safe only after confirming no external dependency.

### 7.4 Recommended next milestone (concrete, zero-cost compliant)
1. **Decision + config:** provide correct Firebase Android config for `com.nexora.app` (and OAuth SHA/client). Confirm the trusted always-on component you will self-host (owned device) for control/provisioning.
2. **Milestone MZ-1 (identity, no Render cutover):** add Firebase Auth SDK/plugin/config for `com.nexora.app`; implement email/password/Google/anonymous/reset/verify/linking in app; add trusted backend Firebase ID-token verification endpoint/middleware; keep legacy auth as fallback until verified.
3. **Milestone MZ-2 (Firestore rules/data):** create Firestore collections/rules for profiles/preferences/devices-public/legal acceptances; migrate legal acceptance writes to trusted-verified path; enable App Check.
4. **Milestone MZ-3 (self-host control plane off Render):** deploy existing backend+MySQL on authorised always-on owned hardware (zero-cost), HTTPS via owned/free mechanism, preserve gateway-agent protocol/env; point app/gateway agents to it; validate; then remove Render references.
5. **Milestone MZ-4 (gateway reality):** only after reachability/CGNAT/power/DNS checks pass, bring one real authorized gateway online; validate real tunnel/handshake/exit IP/revocation.

---

## 8. Evidence map (key files inspected)
- App/config: `frontend/src/lib/config.ts`, `frontend/src/lib/api.ts`, `frontend/src/lib/storage.ts`, `frontend/src/lib/vpn.ts`, `frontend/src/store/authStore.ts`, `frontend/package.json`, `frontend/android/app/build.gradle`, `frontend/android/app/google-services.json`.
- Native VPN: `frontend/android/app/src/main/java/com/nexora/vpn/VpnModule.kt`, `.../service/NexoraVpnService.kt`, `.../state/TunnelState.kt`, `AndroidManifest.xml`.
- Backend: `backend/src/index.js`, `backend/src/config/env.js`, `routes/index.js`, `routes/auth.routes.js`, `routes/devices.routes.js`, `routes/connections.routes.js`, `routes/gatewayAgent.routes.js`, `routes/gatewayOwnership.routes.js`, `routes/legal.routes.js`, `services/auth.service.js`, `services/devices.service.js`, `services/connections.service.js`, `services/gatewayProvisioning.service.js`, `services/gatewayAgent.service.js`, `jobs/gatewayProvisioning.job.js`, `middleware/auth.js`, `middleware/gatewayAgentAuth.js`, `utils/gatewaySigning.js`, migrations `0001`-`0014`.
- Gateway agent: `gateway-agent/src/index.js`, `config.js`, `controlPlane.js`, `.env.example`, `docs/GATEWAY_AGENT_CONTRACT.md`.
- Infra/CI: `docker-compose.yml`, `.github/workflows/build-release-apk.yml`, `infra/*`, `docs/KE_GATEWAY_RUNBOOK.md`.
- Legal: `docs/legal/*.md`, `backend/src/routes/legal.routes.js`, `backend/src/services/legalAcceptance.service.js`.

*End of report. No production migration executed.*
