# Deploying the Kenya Konnect control plane on Render

The backend is a long-lived Node/Express API + MySQL. Render (free plan) is the
current host. Vercel is *not* used for this service (serverless there cannot run
the gateway-provisioning background job, and Vercel provides no MySQL).

## 1. Service settings (Render dashboard)

The service must be configured with these exact values — a start command that
runs at the repo root (e.g. `yarn start`) will fail with
`Couldn't find a package.json file in /opt/render/project/src`:

| Setting | Value |
| --- | --- |
| Root Directory | `backend` |
| Runtime | Node |
| Build Command | `npm ci \|\| npm install` |
| Start Command | `npm run migrate && npm start` |
| Health Check Path | `/health` |
| Branch | `master` |

`npm run migrate` applies `backend/migrations/0001…0014` idempotently
(tracked in the `schema_migrations` table) before the API starts.

Alternatively, `render.yaml` at the repo root defines the same service as a
Render Blueprint (only applies to services created from / synced with it).

## 2. Environment variables (Render dashboard → Environment)

Required:

- `NODE_ENV=production`
- `JWT_ACCESS_SECRET` — long random value (production startup refuses dev values)
- `JWT_REFRESH_SECRET` — long random value
- MySQL connection (Render does not provide MySQL — use any MySQL reachable
  from Render, e.g. TiDB Cloud Serverless or Aiven free tier):
  - `DB_HOST`, `DB_PORT` (3306), `DB_USER`, `DB_PASSWORD`, `DB_NAME`
  - or a single `DATABASE_URL=mysql://user:pass@host:3306/dbname`

Optional:

- `CORS_ORIGINS` — comma-separated web origins; leave unset for mobile-only access
- `NEXORA_PUBLIC_BASE_URL` — the public service URL (e.g. `https://nexora-qypr.onrender.com`)
- `PAYSTACK_*` — only if billing is used

## 3. Verify the deployment

```bash
# from repo root
node backend/scripts/smoke-test.js https://<your-service>.onrender.com
```

The script performs real requests: health, readiness (DB), register, login,
/me, refresh, legal documents, record legal acceptance, logout. Exit code 0 =
all good. Each run creates one throwaway test account.

## 4. Mobile app

`frontend/src/lib/config.ts` defaults to the deployed control plane URL
(currently `https://nexora-qypr.onrender.com`). CI builds the APK with that
URL baked in on every push to `master`. The rolling release is at
https://github.com/DonBabu-ux/Nexora/releases/tag/latest.

## 5. Known limits (honest)

- Render free instances spin down after ~15 min idle; first request after
  idle can take ~30-60 s (health check on wake).
- The gateway-agent must be able to reach this URL over HTTPS; configure its
  `CONTROL_PLANE_URL` accordingly.
- If the DB is unreachable or secrets are unset, the service intentionally
  fails fast at startup instead of serving fake success.
