# Kenya Konnect — Auth Validation Report (Stage 1)

Date: 2026-12-13.

## Actual test results (measured in this environment)

| Check | Result |
|---|---|
| Backend unit tests (`cd backend && npm test`) | **26/26 pass** (device PoP, gateway contract, RouteShift scoring/predicate/enrolment signatures) |
| Frontend typecheck (`npm run typecheck`) | **pass** |
| Frontend Jest (`npm test`) | **8/8 pass** — API error mapping (HTML 503, JSON 401, network), refresh-on-401 retry + no-loop, guest lifecycle |
| Production JS bundle | **pass**; assets copied; `localhost:8081` ×0 |
| Kotlin compile (`:app:compileDebugKotlin`, local Gradle 8.8 + SDK 35) | **BUILD SUCCESSFUL in 5m47s** (pre-existing WiFiShield deprecation warnings only) |
| Live backend probe | `GET /health` → **503**, `POST /auth/login` → **503** (Render “Service Suspended”) — re-measured today |

## Authentication behaviour verified vs. blocked

- **Login/registration code paths**: validated by unit tests + bundle; the
  screens call the real `POST /api/v1/auth/{login,register,refresh}` endpoints,
  persist only tokens (never passwords), and map failures honestly.
- **Live login against the real backend: NOT verified / currently impossible.**
  The configured host's service is suspended at the hosting layer, so no
  credentials can succeed or fail at the application layer. This is an
  operator deployment blocker, not a client bug: unsuspend/redeploy, set
  production env, run migrations through `0013`, rebuild if the host changes.
- **Refresh rotation**: implemented + unit-tested (401 → one refresh → one retry).
  Live rotation unverified until the backend is reachable.
- **Google sign-in**: **not configured** (zero Firebase/Google artifacts in repo;
  see `FIREBASE_CONFIGURATION_REPORT.md`). The button reports this honestly; it
  does not simulate success. Requirement list for enabling it is in that report.
- **Guest mode**: works offline as a local-only session; cannot register devices,
  provision VPN, or access billing (guarded; unit-tested lifecycle).
- **Logout**: clears account + guest storage and returns to Welcome.

## Remaining requirements before “login works” can be claimed

1. Restore/replace the suspended control-plane deployment (operator action).
2. Apply migrations through `0013_user_display_name.sql` on that deployment.
3. On a physical device: register → auto-login → logout → login → session
   refresh after token expiry; capture evidence. Emulator: use the injected
   `http://10.0.2.2:3000` override; physical phone: laptop LAN IP (documented
   in `frontend/src/lib/config.ts`).
4. Google sign-in only after the Firebase/OAuth prerequisites in the Firebase
   report exist. Password-reset endpoint does not exist; forgot-password
   currently explains this instead of pretending.

## Batch 1/2 addendum (2026-12-13)

Re-measured after Batch 1/2 work: backend still returns hosting-layer 503
(Render suspended) for `/health` and `/auth/login`; client now also rotates
refresh tokens on 401 (unit-tested) and persists display_name (0013).
Live login/registration/Google remain **unverified** for the reasons in
FIREBASE_CONFIGURATION_REPORT.md and §Remaining of the original report.
Guest mode and logout verified by unit tests; no plaintext password storage.
