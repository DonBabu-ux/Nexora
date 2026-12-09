# NEXORA M8 Deployment (MySQL + Render/VPS)

## 1) MySQL database
1. Provision MySQL 8 (managed or VPS). Create database/user.
2. Set backend env: `DB_HOST`, `DB_PORT=3306`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
3. Run migrations from the backend:
   ```bash
   cd backend
   npm install
   npm run migrate
   ```
   Migrations are in `backend/migrations/` (MySQL, single dialect).

## 2) Backend env (production)
Required:
- `NODE_ENV=production`
- `PORT=3000`
- `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME`
- `JWT_ACCESS_SECRET` (long random)
- `JWT_REFRESH_SECRET` (long random)
- `NEXORA_PUBLIC_BASE_URL=https://<your-api-domain>`
- `CORS_ORIGINS=https://<your-frontend-domain>` (if any web client)
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_WEBHOOK_SECRET`
- `PAYSTACK_CURRENCY=KES`
- `PAYSTACK_CALLBACK_URL=https://<your-callback-domain>/payment/callback` (or mobile deep link/callback)

## 3) Paystack (live)
- Dashboard webhook URL: `https://<your-api-domain>/api/v1/payments/webhook/paystack`
- Use the same webhook secret in `PAYSTACK_WEBHOOK_SECRET`.
- Server verifies HMAC SHA512 and verifies transaction with Paystack before activating entitlement.

## 4) Mobile app (React Native)
- Set `frontend/src/lib/config.ts` -> `API_BASE_URL` to your deployed backend.
- APK is built by GitHub Actions workflow `.github/workflows/android-build.yml` (artifact `NEXORA-debug-apk`).
- Release APKs are also published on GitHub Releases by `.github/workflows/release-apk.yml` (tag `v*` or manual dispatch).

## 5) End-to-end VPN (real)
Control plane only provisions metadata/config. Real tunnel requires:
- Linux WireGuard gateway(s) (KE/DE/US) with WG keys configured.
- `vpn_servers` rows populated with `public_ip`, `wg_public_key`, `wg_port`, `status='active'`.
- Mobile app generates keypair on-device, calls `/api/v1/connections/connect` with its public key, inserts private key locally into config template, then starts Android VpnService.

Do not route user tunnel traffic through this Node.js server.
