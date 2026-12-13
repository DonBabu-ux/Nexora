# NEXORA M8 — Billing, Admin, Monitoring, Security Hardening (Status)

## Summary
M8 implements the commercial/control-plane hardening layer for NEXORA: real Paystack billing with verified webhooks, subscription entitlements, admin RBAC, monitoring/alerts, legal documents, production deployment artifacts, a web frontend/dashboard, and an Android APK CI workflow.

**Control-plane only.** No VPN tunnel traffic passes through this server. No browsing/DNS/destination logs. No private keys stored server-side.

## Delivered

### 1) Billing (Paystack) — real, server-verified
- `backend/src/modules/payments/*`
- Endpoints:
  - `GET /api/v1/payments/config` (public safe config)
  - `POST /api/v1/payments/initialize` (auth) → creates pending payment + subscription, returns Paystack authorization URL
  - `GET /api/v1/payments/verify/:reference` (auth) → verifies with Paystack API; idempotent
  - `POST /api/v1/payments/webhook/paystack` (signature-verified, idempotent) → source of truth
  - `GET /api/v1/payments/history` (auth)
- Security properties:
  - HMAC SHA512 webhook signature verification (`x-paystack-signature`)
  - Raw body captured for signature verification
  - Idempotent event storage (`payment_webhook_events`) prevents double-credit
  - Amount/currency validated against initialized record before activation
  - Subscription activated only on verified success (never on client-only claim)

### 2) Plans & subscriptions
- `backend/src/modules/subscriptions/routes.js`
- `GET /api/v1/plans` (public)
- `GET /api/v1/subscriptions/me` (auth)
- `POST /api/v1/subscriptions/cancel` (auth, cancel-at-period-end flag)
- Plans seeded in migration (`ESSENTIAL` free, `PLUS`, `PREMIUM` KES).

### 3) Admin / RBAC
- `backend/src/middleware/admin.js` + `backend/src/modules/admin/routes.js`
- Roles: `user`, `support`, `operator`, `admin`
- Admin endpoints (auth + role): overview, users list/detail, role/status/plan management, payments/subscriptions lists, audit logs, gateway view.
- Audit logging for sensitive actions (`backend/src/utils/audit.js`, `audit_logs` table).

### 4) Monitoring & alerts
- `backend/src/modules/monitoring/routes.js`
- `GET /api/v1/monitoring/status` (support+) — DB check + counts + runtime info
- `GET /api/v1/monitoring/gateways/health` — gateway health summary
- `GET /api/v1/monitoring/alerts` (operator+) — threshold alerts (gateway down/degraded, failed payments, invalid webhook signatures)

### 5) Security hardening
- Helmet CSP, CORS allowlist, rate limiting, trust proxy.
- Raw-body webhook verification path.
- Auth sessions re-validated against DB; device revocation enforced.
- Production config guard (`assertSafeConfig`) fails on unsafe prod defaults.
- No secrets in git; `.env` gitignored; `.env.example` provided.

### 6) Legal
- `docs/legal/PRIVACY_POLICY.md`, `TERMS_OF_SERVICE.md`, `REFUND_POLICY.md`
- Served via API: `/api/v1/legal/privacy-policy`, `/terms-of-service`, `/refund-policy`

### 7) Web frontend
- `frontend/` static site served by backend: landing, signup, login, dashboard (plan/billing/devices), payment callback verification.
- Uses same-origin API calls; no secret keys embedded.

### 8) Deployment / ops
- `docker-compose.yml` (API + MySQL + Redis), `backend/Dockerfile`, `.dockerignore`
- `docs/DEPLOY.md`, `docs/PRODUCTION_HARDENING.md`
- DB migration `0004_m8_billing_admin_monitoring.sql`

### 9) Android / CI
- Gradle project files added (`android/build.gradle`, `settings.gradle`, wrapper properties, app build/proguard/resources).
- AndroidManifest includes VPN service/permissions and setup activity.
- GitHub Actions:
  - `.github/workflows/build-release-apk.yml` ("Build & Release NEXORA APK") is the single CI workflow: backend checks + gateway-agent tests + Android debug build, publishing the rolling GitHub Release page (`releases/tag/latest`, asset `NEXORA-debug.apk`) and the `NEXORA-debug-apk` Actions artifact on every push to `master`/`main` (and on `v*` tags).

## Config (env)
See `.env.example`. Required for billing: `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `PAYSTACK_CURRENCY`, `PAYSTACK_CALLBACK_URL`.

## Notes / honest limits
- Paystack is integrated (live keys can be configured via env). M-Pesa/Stripe are not implemented in this code pass; architecture keeps provider-specific code isolated in `payments/`.
- Mobile-money direct M-Pesa STK would be added as a separate provider module with the same server-verified, idempotent entitlement pattern.
- The Android VPN data-plane code is present as M3-M7 scaffold/integration code; real end-to-end tunnel validation requires a configured Linux WireGuard gateway + device testing.
- No absolute security/anonymity guarantees are made.
