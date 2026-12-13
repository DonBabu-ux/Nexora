# Kenya Konnect Deployment (quick)

## Control plane (this repo)
The control plane is the API + web frontend. It NEVER carries VPN tunnel traffic.

### 1) Configure
```bash
cp .env.example .env
# edit .env with real DB/JWT/Paystack values
```

### 2) Start with Docker
```bash
docker compose up -d --build
docker compose exec api node src/db/migrate.js
```

### 3) Verify
```bash
curl -s http://127.0.0.1:3000/health
curl -s http://127.0.0.1:3000/ready
```

### 4) Web frontend
Open `http://127.0.0.1:3000/` (or your domain behind TLS).

### 5) Paystack webhook
Set webhook to `https://<domain>/api/v1/payments/webhook/paystack`.

## Data plane (VPN gateways)
Deploy WireGuard gateways on separate VPS hosts (KE/DE/US etc.). Gateways:
- run WireGuard + Unbound (DNS) + gateway-agent
- report health to control plane
- never share private keys with control plane
See PROJECT_BRIEF.md / BLUEPRINT.md for gateway requirements.
