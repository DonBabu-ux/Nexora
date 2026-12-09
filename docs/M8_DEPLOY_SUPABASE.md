# NEXORA M8 Deployment (Supabase + Render/VPS)

## 1) Supabase (database)
1. Create a Supabase project.
2. In Supabase, get the Postgres connection string (use the pooler/connection string).
3. Set backend env `DATABASE_URL` to that value. Use `DB_SSL=true` (or leave default SSL handling).
4. Run migrations from the backend:
   ```bash
   cd backend
   npm install
   npm run migrate
   ```
   Migrations are in `backend/migrations_pg/`.

## 2) Backend env (production)
Required:
- `NODE_ENV=production`
- `PORT=3000` (or platform port)
- `DATABASE_URL=...` (Supabase Postgres)
- `JWT_ACCESS_SECRET` (long random)
- `JWT_REFRESH_SECRET` (long random)
- `NEXORA_PUBLIC_BASE_URL=https://<your-api-domain>`
- `CORS_ORIGINS=https://<your-frontend-domain>` (if any web client)
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_WEBHOOK_SECRET`
- `PAYSTACK_CURRENCY=KES`
- `PAYSTACK_CALLBACK_URL=https://<your-callback-domain>/payment/callback` (frontend deep link / hosted callback)

## 3) Paystack (live)
- Dashboard webhook URL: `https://<your-api-domain>/api/v1/payments/webhook/paystack`
- Use the same webhook secret in `PAYSTACK_WEBHOOK_SECRET`.
- Server verifies HMAC SHA512 and verifies transaction with Paystack before activating entitlement.

## 4) Mobile app (React Native)
- Set `frontend/src/lib/config.ts` -> `API_BASE_URL` to your deployed backend.
- APK is built by GitHub Actions workflow `.github/workflows/android-build.yml` (artifact `NEXORA-debug-apk`).

## 5) End-to-end VPN (real)
Control plane only provisions metadata/config. Real tunnel requires:
- Linux WireGuard gateway(s) (KE/DE/US) with WG keys configured.
- `vpn_servers` rows populated with `public_ip`, `wg_public_key`, `wg_port`, `status='active'`.
- Mobile app generates keypair on-device, calls `/api/v1/connections/connect` with its public key, inserts private key locally into config template, then starts Android VpnService.

Do not route user tunnel traffic through this Node.js server.
