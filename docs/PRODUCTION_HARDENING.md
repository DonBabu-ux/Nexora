# Kenya Konnect Production Hardening & Deployment (M8)

This document is the practical production-hardening checklist for the Kenya Konnect control plane. It is **control-plane only** and must never carry VPN data-plane traffic.

## 1. Security hardening (apply before go-live)

### Secrets & config
- Store all secrets in environment variables or a secret manager (never in git). `.env` is gitignored.
- Rotate: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DB_PASSWORD`, Paystack secrets on compromise or staff change.
- Use strong, unique secrets (32+ bytes random). Never use the dev defaults in production.
- Restrict DB/Redis to private network / localhost. Do not expose MySQL/Redis to the public internet.

### API & transport
- Terminate TLS at Nginx/Caddy (Let's Encrypt). Force HTTPS. Set HSTS.
- Keep `trust proxy` enabled only behind a known reverse proxy.
- Rate limit auth and payment endpoints (already enabled globally; tighten per-route in production).
- CORS: set `CORS_ORIGINS` to your real web/app origins only.
- Helmet CSP is enabled; keep it strict. Only allow required origins (Paystack).

### Auth & sessions
- Passwords hashed with Argon2id. Never log passwords or tokens.
- Access tokens are short-lived; refresh tokens are rotated and stored hashed server-side.
- Device revocation invalidates sessions (enforced in auth middleware).

### Payments (Paystack)
- **Server-side verification only.** A subscription is activated only by verified webhook (`charge.success`) or verified `/transaction/verify` response. Never trust the client alone.
- Webhook endpoint: `POST /api/v1/payments/webhook/paystack` with HMAC SHA512 signature verification (`x-paystack-signature`).
- Webhook events are stored idempotently (`payment_webhook_events`) to prevent double-crediting.
- Amount and currency are validated against the initialized payment before activation.
- Keep Paystack keys in server env vars. The public key is safe for the frontend; the secret key is NEVER exposed to clients.

### Data protection / honesty
- No browsing history, DNS query logs, or destination logs.
- No private WireGuard keys stored server-side (devices generate/keep them).
- DataSense stores aggregates only, and must remain consent-based.

### Admin & audit
- Role-based access (`user`, `support`, `operator`, `admin`) enforced server-side.
- Audit log records admin actions and sensitive billing/security events.
- Admin endpoints require auth + role.

### Dependency & OS hygiene
- Run `npm audit` in CI; patch regularly.
- Pin Node to LTS (20+). Use minimal base images.
- Run container as non-root (Dockerfile does this).

## 2. Monitoring & alerts

- Health: `GET /health` (liveness), `GET /ready` (DB readiness).
- Metrics/status (auth + role): `GET /api/v1/monitoring/status`.
- Gateway health summary: `GET /api/v1/monitoring/gateways/health`.
- Alerts (operator+): `GET /api/v1/monitoring/alerts` (gateway down/degraded, failed payments, invalid webhook signatures).

Recommended production additions (infrastructure level):
- Uptime checks on `/health` and `/ready`.
- Log aggregation (stdout JSON) + alert on 5xx spikes and webhook signature failures.
- DB backups (daily) + restore test.
- Gateway agent heartbeats into `vpn_server_health` (already modeled).

## 3. Deployment (control plane)

### Docker (recommended)
1. Create a production `.env` (from `.env.example`) with real secrets.
2. Build and start:
   ```bash
   docker compose up -d --build
   ```
3. Run migrations:
   ```bash
   docker compose exec api node src/db/migrate.js
   ```
4. Put Nginx/Caddy in front with TLS, proxying to `127.0.0.1:3000`.

### Non-docker
- Node 20+, MySQL 8, Redis (optional).
- Process manager: `pm2` or systemd.
- Reverse proxy: Nginx with TLS.

### Nginx (example)
```nginx
server {
  listen 443 ssl http2;
  server_name api.yourdomain.com;
  # ssl_certificate /etc/letsencrypt/live/.../fullchain.pem;
  # ssl_certificate_key /etc/letsencrypt/live/.../privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

## 4. Paystack go-live checklist
- Set live keys in env (`PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_WEBHOOK_SECRET`).
- In Paystack dashboard set webhook URL to: `https://<your-domain>/api/v1/payments/webhook/paystack`.
- Ensure the webhook secret matches.
- Set `PAYSTACK_CALLBACK_URL` to `https://<your-domain>/payment/callback.html`.
- Make a small real test transaction, confirm webhook is received (200), and confirm plan activates.
- Confirm idempotency: replaying the same webhook does not double-activate or double-record.

## 5. Backups & recovery
- Automated daily MySQL backups; encrypt at rest; retain 7-30 days.
- Test restore regularly.
- Store `.env`/secrets in a secure vault, not in backups alongside public artifacts.

## 6. Incident response
- If key leak suspected: rotate Paystack/JWT/DB secrets immediately, revoke sessions, review audit logs.
- If gateway compromised: drain gateway, rotate WG keys, reprovision from clean image.

## 7. Honest security note
Kenya Konnect improves privacy and security on untrusted networks, but no system can guarantee absolute anonymity, invisibility, or perfect security. Do not claim otherwise.
