# Kenya Konnect — Authentication Audit (Stage 1)

Date: 2026-12-13. Primary auth remains Node.js/Express + MySQL + JWT. No Supabase introduced.

## Backend (actual implementation)

| Area | Finding |
|---|---|
| Routes | `POST /api/v1/auth/{register,login,refresh,logout}`, `GET /auth/me` (`backend/src/routes/auth.routes.js`), rate-limited (20/min auth, 30/min refresh). |
| Passwords | Argon2id hashing (`hashPassword`/`verifyPassword`); min 10 chars at registration; dummy-hash verify for unknown users (timing-oracle mitigation). Plaintext passwords are never stored or logged. |
| Sessions | JWT access token (15 min default) + rotating refresh token; only SHA-256 hash of refresh token stored in `user_sessions`; refresh rotates and revokes the old session; device-bound sessions are re-checked against device status on every request and refresh. |
| Users schema | `vpn_users(id, email UNIQUE, password_hash, status, plan_tier, role…)`. **No display-name column existed** — registration full name was collected client-side only. |
| Device binding | Login optionally binds `deviceId` (U-5) with one unbound retry on 403 so revoked-device users can still sign in and reset identity; VPN connect remains blocked for revoked devices. |

## Frontend (actual implementation, pre-repair gaps)

| # | Gap found | Fix applied in Stage 1 |
|---|---|---|
| A-1 | Refresh token stored at login but **never used** — sessions died at access-token expiry despite a valid refresh token. | `api.ts` now performs one-shot refresh-on-401: exchange refresh token, persist rotated pair, retry original request once. Failure surfaces the original 401. Unit-tested. |
| A-2 | Full name collected at signup but discarded (backend schema strips unknown fields; no column). | Migration `0013_user_display_name.sql` adds nullable `display_name`; register/login/`/me` return it, with pre-0013 fallback queries so older DBs keep working. |
| A-3 | API base URL hard-coded to the suspended Render host with no override for emulator/LAN development. | `config.ts` resolves an injected `__KENYA_KONNECT_API_BASE_URL__` global (emulator `10.0.2.2:3000`, physical phone = laptop LAN IP — never `localhost` on-device), defaulting to the deployed HTTPS host. |
| A-4 | Google sign-in button existed with no configuration behind it. | Left as an honest “not configured” notice (no fake success). Exact missing configuration is listed in `FIREBASE_CONFIGURATION_REPORT.md`. |
| A-5 | No password-reset endpoint exists. | Forgot-password explains reset is not enabled in this build; no invented endpoint, no fake email. |
| A-6 | Guest session is local-only (AsyncStorage), correctly separated from account storage keys. Passwords are never persisted anywhere on-device. | Verified; unchanged. |

## The 503 (root cause, re-measured)

`GET /health` and `POST /auth/login` on the configured host return Render's
`503` + `x-render-routing: suspend` + “This service has been suspended” HTML.
The request never reaches Express/MySQL. Code-side handling is now honest and
retryable (typed `ApiError`); the remaining fix is operator-side: unsuspend/
redeploy the service, set production env, run migrations (through `0013`),
and rebuild if the hostname changes. See `KENYA_KONNECT_AUTH_VALIDATION_REPORT.md`.

## Batch 1/2 addendum (2026-12-13)

A-1 fixed (refresh-on-401 rotation in api client, tested). A-2 fixed
(migration 0013 + register/login/`/me` display_name with fallback).
A-3 mitigated in code (injectable API base URL); the configured production
host remains suspended at Render — operator redeploy still required.
A-4/A-5 unchanged by design: Google unconfigured (FIREBASE_CONFIGURATION_REPORT.md),
no password-reset endpoint exists. Guest mode verified by unit tests.
