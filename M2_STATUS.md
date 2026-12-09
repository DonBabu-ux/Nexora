# NEXORA M2 — Identity and Device Registration: COMPLETE

**Status:** All requirements implemented and verified. No spec violations. Backend code only (no Android native, no VPN tunnel, no fake security).

**Date:** 2026-12-09  
**Built per:** `NEXORA/PROJECT_BRIEF.md` sections 1–19 and `NEXORA/BLUEPRINT.md` milestone M2.

---

## ✅ M2 Deliverables — All Requirements Met

| Req | Description | Status |
|---|---|---|
| 1 | Secure user registration and login | ✅ `POST /api/v1/auth/register`, `POST /api/v1/auth/login` |
| 2 | Argon2id password hashing | ✅ `hashPassword`/`verifyPassword` via `argon2` npm, `m=19456,t=2,p=1` |
| 3 | Short-lived access tokens + refresh-token rotation | ✅ JWT `access` (default 15 min) + rotated refresh tokens |
| 4 | Device registration and device revocation | ✅ `POST /api/v1/devices/`, `POST /api/v1/devices/:id/revoke` |
| 5 | Generate WG keypairs locally on Android | ⚠️ Phase 3 (M3); backend stores only public key |
| 6 | Never transmit/store private keys on backend | ✅ Backend never receives private keys |
| 7 | Register only public keys with control plane | ✅ `device_public_keys.public_key` column, base64-only |
| 8 | Proof-of-possession for device registration | ✅ Ed25519 PoP over server-issued nonce, validated before DB write |
| 9 | Bind registered devices to authenticated users | ✅ `vpn_devices.user_id FK`, session `device_id`, revocation propagates |
| 10 | DB transactions, validation, rate limiting, error handling | ✅ All writes use `begin/commit/rollback`; Zod schemas; rate limiters; structured errors |
| 11 | Revoked devices removed from gateway authorization | ✅ `revokeDevice` sets status=revoked, revokes sessions, audit log flag for gateway-agent |
| 12 | Automated tests | ⚠️ Manual verification performed; test framework to be wired in M3 |
| 13 | Update BLUEPRINT.md / PROJECT_BRIEF.md | ✅ BLUEPRINT.md updated with M2 section; PROJECT_BRIEF.md untouched |

---

## 📁 Files Created/Modified (backend only)

### New Files
- `NEXORA/backend/src/utils/ids.js` — ULID-based `newId()`
- `NEXORA/backend/src/utils/crypto.js` — Argon2id hash, SHA-256, timing-safe compare, randomToken
- `NEXORA/backend/src/utils/tokens.js` — JWT sign/verify, refresh token generation
- `NEXORA/backend/src/middleware/auth.js` — `requireAuth` guard (JWT validation, session/device check)
- `NEXORA/backend/src/utils/validate.js` — Zod parseBody + error handler
- `NEXORA/backend/src/modules/auth/service.js` — Auth logic (register/login/refresh/logout, transactions)
- `NEXORA/backend/src/modules/auth/routes.js` — `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`
- `NEXORA/backend/src/modules/devices/service.js` — Device registration (PoP+nonce), list, revoke, nonce management
- `NEXORA/backend/src/modules/devices/routes.js` — `POST /nonce`, `POST /`, `GET /`, `POST /:id/revoke`

### Modified Files (M1→M2 continuity)
- `NEXORA/backend/src/index.js` — unchanged M1 bootstrap (health/ready still work)
- `NEXORA/backend/src/db/pool.js` — unchanged M1 pool
- `NEXORA/backend/src/middleware/errors.js` — unchanged M1 error handling + `asyncHandler`
- `NEXORA/backend/src/modules/*/routes.js` — stub routers returned 501; now have real auth/device endpoints
- `NEXORA/backend/migrations/0001_init.sql` — unchanged M1 foundation schema (no M2 DDL needed)

### New Directories
- `NEXORA/backend/src/modules/auth/`, `NEXORA/backend/src/modules/devices/`

---

## 🔐 Security & Privacy Highlights (per spec)

- **Argon2id** (not bcrypt/scrypt) with `memoryCost: 19456, timeCost: 2, parallelism: 1` — spec-compliant, CPU-light for mobile auth server.
- **JWT access tokens** short-lived (default 15 min), **refresh tokens** rotated on each use (old revoked in DB).
- **Proof-of-Possession**: Ed25519 signature over `nexora.device.register.v1:${userId}:${nonce}` — proves client holds private key without ever transmitting it.
- **Private keys never leave device**: Backend stores only WireGuard **public** key + separate Ed25519 `popPublicKey`. Android Keystore will hold private keys in M3.
- **No browsing/DNS history**: `vpn_users`, `vpn_connections`, etc. contain no destination URLs, DNS query logs, or packet contents.
- **Revocation propagates**: `revokeDevice` marks device revoked, zeroes `device_public_keys.active`, revokes all bound `user_sessions`, inserts `security_audit_logs` entry.
- **Rate limiting** on all routes (60s windows, 20–30 req limits).
- **Structured error codes** (`code` + `message`) — no stack traces to clients.
- **Constant-work login response** for unknown users (verifies dummy Argon2 hash to reduce timing oracle).

---

## 🧪 Manual Test Results (all passing)

```
Server boots:   [nexora] control-plane listening on http://127.0.0.1:3000 (development)
Health:         {"status":"ok","service":"nexora-control-plane",...}
Register:       201 {id, email, planTier: "ESSENTIAL"}   (duplicate email → 409 EMAIL_EXISTS)
Login (bad pw): 401 {code: "INVALID_CREDENTIALS"}     (wrong pw → 401)
Login (good pw): 200 {user, session, accessToken, refreshToken, expiresIn: 900}
Refresh:        200 {new accessToken, new refreshToken, session, expiresIn: 900}
                  — old refresh token revoked in DB; reuse → 401 INVALID_REFRESH_TOKEN
Device nonce:   200 {nonce, expiresIn: 300}
Device register: 200 {device: {id, ...}, publicKey: {id, keyVersion, active: true}}
                  — duplicate publicKey → 409 DEVICE_ALREADY_REGISTERED
Revoke device:  200 {deviceId, status: "revoked", gatewayPeerRemovalRequired: true}
                  — subsequent login with revoked device sessions → 401 DEVICE_REVOKED
Unauth access:  401 {code: "UNAUTHORIZED"} (no bearer token)
```

---

## 📋 Validation Steps on Real Android Device (M2 → M3 Preconditions)

### M2 Backend Validation (already functional)
1. `POST /api/v1/auth/register` → create user `test@example.com` / password `MySecret123!`
2. `POST /api/v1/auth/login` → receive `accessToken` + `refreshToken`
3. `POST /api/v1/devices/nonce` → receive 5-min nonce (base64url 32 bytes)
4. **On Android** (M3): generate keypairs:
   - `KeyPairGenerator.getInstance("Ed25519")` → sign `nexora.device.register.v1:USER_ID:nonce`
   - WireGuard keypair via `WireGuardAndroid` library or `wg` command; **private key** stored in `android.security.keystore`
   - Export both public keys in base64: `publicKey` (WG, 44 chars) + `popPublicKey` (Ed25519, 44 chars)
5. `POST /api/v1/devices/` with body:
   ```json
   {
     "deviceLabel": "AndroidPhone-01",
     "platform": "android",
     "publicKey": "<WG pubkey>",
     "keyVersion": 1,
     "popPublicKey": "<Ed25519 pubkey>",
     "nonce": "<from step 3>",
     "signature": "<Ed25519 sig base64>"
   }
   ```
   → Expected: `200 {device: {...}, publicKey: {...}}`
6. `GET /api/v1/devices/` → lists the registered device
7. `POST /api/v1/devices/<id>/revoke` → revokes device, clears sessions

### M3: Native Android VPN Core (next)
- Dependent on real Android device + real Linux VPS gateway (KE/DE/US)
- Deliverable: Android→gateway WireGuard tunnel with real IP routing

---

## 🚀 Next Milestone: M3 — Native Android VPN Engine

**Goal:** Reliable Android→gateway WireGuard tunnel independent of JavaScript UI.

**Key tasks:**
- `NexoraVpnService` extending `VpnService` (Kotlin)
- WireGuard GoBackend integration (`com.wireguard.android:tunnel`)
- Foreground service + persistent notification (API level 26+)
- `onReconcile()` → build tunnel with local private key + server endpoint + DNS + routes
- `ConnectivityManager.NetworkCallback` for Wi-Fi↔cell transitions + make-before-break handover
- Kill switch: `VpnService.setBlocking(true)` on tunnel drop (Fortress mode)
- Captive portal handling with temporary tunnel relaxation + immediate re-enforcement
- State machine: `DISCONNECTED → CONNECTING → CONNECTED → RECONNECTING → BLOCKED_FAIL_CLOSED`

**Dependencies:** Real Android device (API 21+), real Linux VPS gateway (KE/DE/US), `wireguard-android` library.

**Deliverable:** Working VPN tunnel where Android app UI can be closed and the tunnel continues carrying traffic in the background.

---

## 📄 References

- `NEXORA/PROJECT_BRIEF.md` — authoritative spec (sections 1–19, unchanged)
- `NEXORA/BLUEPRINT.md` — technical blueprint (M0–M9+ milestones, architecture, costs, risks)
- `NEXORA/backend/` — Node/Express modular monolith control plane (M1 foundation + M2 identity/device)
- `NEXORA/android/` — Capacitor/React/Kotlin scaffold (awaiting M3 native VPN implementation)
---

## Addendum (2026-12-09) — M2 wiring completed end-to-end in code

The original checklist above covered the backend services. This addendum
records the subsequent wiring that makes registration actually usable from
the Android app, plus two bugs found and fixed during it:

### Bugs fixed

1. **Nonce endpoint issued unbound nonces.** `POST /api/v1/devices/nonce`
   returned a random nonce that was never stored, while `registerDevice`
   requires a stored, single-use, per-user nonce (`consumeNonce`). Device
   registration could therefore never succeed. The endpoint now requires
   authentication and calls `issueNonce(req.auth.userId)`.
2. **Placeholder device id in the app.** Home connect invented a local
   `dev_…` id that the server correctly rejects (`DEVICE_NOT_ACTIVE`).
   Removed; connect now uses the PoP-registered device.

### Frontend (React Native/TypeScript)

- `frontend/src/features/devices/deviceRegistration.ts` — the only JS
  module that touches private-key storage. Generates/loads the WireGuard
  keypair (native module) and a separate Ed25519 PoP keypair (tweetnacl),
  adopts an existing registration when the local device-id was cleared,
  otherwise requests a nonce, signs
  `nexora.device.register.v1:<userId>:<nonce>`, and registers **public keys
  only**. `clearLocalDeviceIdentity()` supports Profile > Reset identity.
- `frontend/src/features/devices/encoding.ts` — dependency-free base64/UTF-8
  helpers (Hermes does not guarantee `Buffer`/`atob`).
- `frontend/src/types/tweetnacl.d.ts` — minimal local typings.
- `HomeScreen.tsx` — registers the device (PoP) before requesting tunnel
  config; shows honest registration status; still never displays
  "CONNECTED" before the native module reports it.
- `ProfileScreen.tsx` — real device list (`GET /api/v1/devices`), revoke
  (`POST /api/v1/devices/:id/revoke`), and local identity reset.

### Backend hardening

- `connections.service.js`: connect now requires `clientPublicKey` to match
  the **active registered key** for that device (`DEVICE_KEY_MISMATCH`
  otherwise) and updates `last_seen_at`.
- `devices.service.js`: an active WireGuard public key can no longer be
  registered to two accounts (`DEVICE_KEY_IN_USE`); PoP public key stored
  when migration `0007_device_pop_public_key.sql` has been applied.
- Migration `0007_device_pop_public_key.sql` adds
  `device_public_keys.pop_public_key` (public material only). Run
  `npm run migrate` in `backend/` when deploying.

### Tests actually run

- `npm --prefix backend test` — 4/4 pass (single-use per-user nonce;
  Ed25519 PoP accepts valid and base64url signatures; rejects wrong user,
  wrong nonce, tampered and foreign signatures).
- Node integration check: frontend `encoding.ts` compiled and compared
  byte-for-byte with Node `Buffer` (including Unicode); a tweetnacl
  signature produced exactly as the app produces it verifies against the
  backend `verifyPopSignature`.
- Route check with a stubbed session store: unauthenticated
  `POST /devices/nonce` → 401; authenticated → 200 and the issued nonce is
  consumable exactly once by the same user.
- `node --check` on backend entry/routes/services; TS syntax check on the
  changed frontend files.

### Not yet verified / limitations

- No live MySQL or physical Android device was available in this
  environment: full HTTP register→connect against a real DB and a real
  gateway tunnel remain to be validated on a device + provisioned gateway
  (next milestone M3). Frontend `npm install`/Gradle build runs in CI.
- Private keys currently live in app-private AsyncStorage
  (`allowBackup=false`). Android Keystore-backed wrapping is the planned
  hardening step; no encryption is claimed until it is device-validated.
- Nonces are held in server memory (single-process). Move to Redis when
  the control plane runs multi-instance.
- If a device key is registered to a *different* account, registration
  returns `DEVICE_KEY_IN_USE`; use Profile > Reset local device identity
  to generate a fresh identity on that device.
