# Kenya Konnect

Kenya Konnect is an intelligent network platform (Android-first) that combines secure VPN connectivity (WireGuard), Wi-Fi protection, threat blocking, data insights, and account/billing management.

> Honest security: Kenya Konnect improves privacy and security on untrusted networks, but does **not** claim absolute anonymity, invisibility, or perfect security.

## What's in this repo

- `backend/` — Node.js/Express control-plane API (auth, devices, gateways, payments, admin, monitoring). **Does not carry VPN tunnel traffic.** MySQL migrations in `backend/migrations/`.
- `frontend/` — React Native (TypeScript) Android-first app + native Android VPN module (`frontend/android/`, VpnService + WireGuard GoBackend).
- `gateway-agent/` — gateway-side agent that pulls signed WireGuard peer operations from the control plane and applies them locally (see `docs/GATEWAY_AGENT_CONTRACT.md`).
- `infra/` — gateway/infra scaffolding (Ansible/Docker/scripts).
- `docs/` — Legal, deployment, gateway contract/runbook/checklist docs. See `FINAL_COMPLETION_REPORT.md` for the overall status assessment.
- `docker-compose.yml` — Control-plane deployment (API + MySQL + Redis).

## Quick start (local)

```bash
cp .env.example .env
# fill DB/JWT values; add Paystack keys for billing

cd backend
npm install
npm run migrate
npm run dev
```

Open http://127.0.0.1:3000

## Production (Docker)

```bash
cp .env.example .env
# set real production secrets
docker compose up -d --build
docker compose exec api node src/db/migrate.js
```

Then place Nginx/Caddy with TLS in front of `127.0.0.1:3000`.

## Paystack (billing)

Set in `.env` (server-only):
- `PAYSTACK_SECRET_KEY`
- `PAYSTACK_PUBLIC_KEY`
- `PAYSTACK_WEBHOOK_SECRET`
- `PAYSTACK_CURRENCY` (e.g. KES)
- `PAYSTACK_CALLBACK_URL` (e.g. `https://your-domain.com/payment/callback.html`)

Paystack dashboard webhook URL:
`https://your-domain.com/api/v1/payments/webhook/paystack`

Subscriptions are activated **only** after verified server-side Paystack confirmation (webhook signature + transaction verification). Client-only success is never trusted.

## Android APK

- **One CI workflow** builds and publishes the APK: `.github/workflows/build-release-apk.yml` ("Build & Release NEXORA APK"). It runs on every push to `master`/`main` (and on `v*` tags) and has three jobs: backend checks, gateway-agent tests, and the Android build.
- **Release page (single, always current):** https://github.com/DonBabu-ux/Nexora/releases/tag/latest — asset **`NEXORA.apk`**.
  This is the **release variant**: the JavaScript bundle is packaged inside the APK (`assets/index.android.bundle`), so the app starts **without Metro, without a development machine and without internet access to it**. arm64-v8a, minSdk 24 / targetSdk 35.
- Install it with:
  ```bash
  adb uninstall com.nexora.app     # once, if an older build is installed (signing key changed)
  adb install NEXORA.apk
  ```
- **Actions artifacts:** the same run also uploads `NEXORA-release-apk` (standalone) and `NEXORA-debug-apk` (Metro development build, **no** JS bundle — it needs `adb reverse tcp:8081 tcp:8081`).
- The release APK is signed with a **test-only key** that is committed to the repository so CI can ship a stable signature unattended. Replace it with a private key + the `ANDROID_KEYSTORE_*` secrets before any real distribution.
- Frontend native-library versions are pinned exactly in `frontend/package.json` with a committed `frontend/package-lock.json`; CI installs with `npm ci --legacy-peer-deps`. RN libraries must stay compatible with React Native 0.74.5.
- Bundling root cause analysis and build verification evidence: `ANDROID_BUNDLE_FIX_REPORT.md`.

## Security / privacy model

- No browsing history collection.
- No DNS query or destination-content logging.
- WireGuard private keys are generated/stored on-device (not on server).
- Control plane is separate from VPN data plane.

See `PROJECT_BRIEF.md` for the authoritative spec.
