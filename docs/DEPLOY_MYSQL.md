# Kenya Konnect M8 Deployment (MySQL + Render/VPS)

## 1) MySQL database
1. Provision **MySQL 8.0** (managed or VPS; validated on 8.0.46 in M3.7).
   Create database/user.
   - Auth plugin note: MySQL 8.0 defaults to `caching_sha2_password`. Over a
     plaintext connection the Node driver cannot retrieve the RSA key, so
     either (a) use TLS to MySQL, or (b) create the app user with
     `IDENTIFIED WITH mysql_native_password`, or (c) set
     `allowPublicKeyRetrieval` in the driver (accepts MITM risk on that hop —
     avoid outside trusted docker/VPC networks). MySQL 8.4 removed
     `mysql_native_password`: do not upgrade the compose image to 8.4 until
     TLS-to-MySQL is implemented (compose pins `mysql:8.0` intentionally).
2. Set backend env: `DB_HOST`, `DB_PORT=3306`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
3. Run migrations from the backend:
   ```bash
   cd backend
   npm install
   npm run migrate
   ```
   Migrations are in `backend/migrations/` (MySQL 8 syntax, single dialect),
   applied in filename order and recorded in `schema_migrations`.
   - Re-running is safe (applied migrations are skipped; duplicate column/
     index errors from a partially applied migration are tolerated).
   - There are no down migrations: MySQL DDL auto-commits, so recovery is
     forward-fix — fix the failing statement, re-run `npm run migrate`.
   - Verified in M3.7 on MySQL 8.0.46: clean install, upgrade from an
     M2-era (0001–0007) database with live rows, and partial-application
     recovery all pass. See `M3_7_VALIDATION_REPORT.md`.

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
- APK is built by the single GitHub Actions workflow `.github/workflows/build-release-apk.yml` (artifact `NEXORA-debug-apk`).
- The same workflow publishes the newest APK to one rolling GitHub Release page: https://github.com/DonBabu-ux/Nexora/releases/tag/latest (asset `NEXORA-debug.apk`). Every push to `master`/`main` replaces that asset.

## 5) End-to-end VPN (real)
Control plane only provisions metadata/config. Real tunnel requires:
- Linux WireGuard gateway(s) (KE first) with WG keys configured.
- `vpn_servers` rows populated with `public_ip`, `wg_public_key`, `wg_port`, `status='active'`.
- The gateway agent (`gateway-agent/`) running on each gateway with an active
  credential — in `GATEWAY_PROVISIONING_MODE=agent` (default) the control
  plane issues tunnel config only after the agent confirms peer provisioning.
  See `docs/KE_FIRST_GATEWAY_CHECKLIST.md` and `docs/GATEWAY_AGENT_CONTRACT.md`.
- Mobile app generates keypair on-device, calls `/api/v1/connections/connect` with its public key, inserts private key locally into config template, then starts Android VpnService.

Do not route user tunnel traffic through this Node.js server.
