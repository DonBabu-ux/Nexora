# KE First Gateway — Exact Operator Runbook (M3.8)

> **Not executed yet.** No VPS has been purchased or provided for this
> milestone, and no commands below have been run against external
> infrastructure (see `M3_8_GATEWAY_VALIDATION_REPORT.md` for blockers).
> Each step states its effect. Run as root on the VPS unless noted.
> Control plane first: backend deployed on MySQL 8.0 with migrations
> through 0008, public HTTPS API URL known.

## 0. Prerequisites

- One Ubuntu 24.04 VPS, ~1–2 vCPU / 1–2 GB RAM, public IPv4, bandwidth TBD.
- Operator SSH key installed; you know the VPS public IP and egress interface
  name (`ip route show default` → e.g. `eth0`).
- Control plane HTTPS URL, e.g. `https://api.example.com`.

## 1. Inspect before changing (read-only)

```bash
cat /etc/os-release; hostname; ip -br addr; ip route show default
sudo ss -lunp   # anything already listening on UDP?
sudo nft list ruleset 2>/dev/null || sudo iptables -L -n
ls /etc/wireguard 2>/dev/null || echo "no existing wireguard config"
```

Effect: none. Abort if a WireGuard config or custom firewall already exists
— do not overwrite; reconcile manually first.

## 2. Install packages

```bash
sudo apt-get update
sudo apt-get install -y wireguard unattended-upgrades unbound
```

Effect: installs WireGuard tools/kernel module support, unattended security
updates, and the Unbound DNS resolver. No services started yet except
Unbound's package default (configured below before use).

```bash
sudo systemctl enable unattended-upgrades
```

## 3. Forwarding + firewall (nftables)

```bash
cat > /etc/sysctl.d/99-nexora.conf <<'EOF'
net.ipv4.ip_forward=1
EOF
sudo sysctl -p /etc/sysctl.d/99-nexora.conf
```

Effect: kernel IPv4 forwarding for the tunnel (required for NAT below).
IPv6: clients currently receive `::/0` in the template — either add ipv6
forwarding + NAT66 + a routed prefix, or (simpler for test) keep IPv6
blocked at the client until the M4 leak work decides policy. Decision must
be recorded (§8 of the validation report) — do not silently leak.

```bash
sudo tee /etc/nftables.d/nexora.nft >/dev/null <<'EOF'
table inet nexora {
  chain input {
    type filter hook input priority 0; policy drop;
    iif "lo" accept
    ct state established,related accept
    iifname "eth0" udp dport 51820 accept
    iifname "eth0" tcp dport 22 accept
    icmp type echo-request limit rate 5/second accept
  }
  chain forward {
    type filter hook forward priority 0; policy drop;
    iifname "wg0" oifname "eth0" accept
    iifname "eth0" oifname "wg0" ct state established,related accept
  }
  chain postrouting {
    type nat hook postrouting priority 100;
    oifname "eth0" ip saddr 10.66.0.0/24 masquerade
  }
}
EOF
sudo nft -f /etc/nftables.d/nexora.nft
sudo systemctl enable --now nftables || true
```

Effect: default-drop firewall; inbound **only** SSH(22), WireGuard UDP/51820,
ICMP ping (rate-limited); forwards wg0→internet, NATs the tunnel pool.
Replace `eth0` with your egress interface. The agent needs no inbound ports.

## 4. WireGuard interface `wg0`

```bash
cd /etc/wireguard
umask 077
wg genkey | tee private.key | wg pubkey > public.key
cat > wg0.conf <<EOF
[Interface]
Address = 10.66.0.1/24
ListenPort = 51820
PrivateKey = $(cat private.key)

[Peer]
# Client peers are added at runtime by the gateway-agent (wg set ...).
# Do NOT put client keys here unless managing manually outside the agent.
EOF
chmod 600 wg0.conf private.key
sudo systemctl enable --now wg-quick@wg0
sudo wg show wg0     # verify: listening port 51820, your public key
cat public.key       # -> register this as vpn_servers.wg_public_key
```

Effect: interface up with **zero peers** (peers are provisioned live by the
agent; nothing is persisted into wg0.conf at runtime, so a reboot starts
clean and the agent sync re-provisions desired peers).

## 5. DNS for clients (Unbound on 10.66.0.1)

```bash
cat > /etc/unbound/unbound.conf.d/nexora.conf <<'EOF'
server:
  interface: 10.66.0.1
  access-control: 10.66.0.0/24 allow
  do-not-query-localhost: no
  private-address: 10.66.0.0/24
  log-queries: no
EOF
sudo systemctl restart unbound
dig @10.66.0.1 example.com   # must answer without enabling query logs
```

Effect: clients resolve via the gateway; `log-queries: no` keeps the
no-DNS-history product rule.

## 6. Register gateway + issue agent credential (control plane)

```sql
-- via your normal admin tooling against the control-plane MySQL:
-- vpn_servers row: location_id=<KE Nairobi>, name='ke-1',
-- hostname/public_ip=<VPS IP>, wg_public_key=<public.key>, wg_port=51820,
-- status='active', capacity_score=100, wg_interface='wg0',
-- address_pool_cidr='10.66.0.0/24'
```

```bash
# As a Kenya Konnect admin user (JWT):
curl -X POST https://api.example.com/api/v1/admin/gateways/<SERVER_ID>/credentials \
  -H "Authorization: Bearer <ADMIN_JWT>" -H 'Content-Type: application/json' \
  -d '{"label":"ke-1"}'
# -> save .secret NOW (shown once) -> becomes GATEWAY_SECRET on the VPS
```

Effect: creates a hash-only credential row; the raw secret exists only in
this response and must go straight into the VPS env file.

## 7. Install + start the agent

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin nexora-agent
sudo mkdir -p /opt/nexora && sudo cp -r gateway-agent /opt/nexora/gateway-agent
cat > /opt/nexora/gateway-agent/.env <<EOF
CONTROL_PLANE_URL=https://api.example.com
GATEWAY_ID=<SERVER_ID>
GATEWAY_SECRET=<secret-from-step-6>
WG_INTERFACE=wg0
MOCK_WG=false
WG_USE_SUDO=true
EOF
sudo chown -R nexora-agent /opt/nexora/gateway-agent
sudo chmod 600 /opt/nexora/gateway-agent/.env

# Least-privilege wg access: allow ONLY setting peers on wg0.
echo 'nexora-agent ALL=(root) NOPASSWD: /usr/bin/wg set wg0 peer * allowed-ips *, /usr/bin/wg set wg0 peer * remove' \
  | sudo tee /etc/sudoers.d/nexora-agent-wg
sudo chmod 440 /etc/sudoers.d/nexora-agent-wg
```

> Set `WG_USE_SUDO=true` in the agent `.env` so it invokes
> `sudo -n wg …` under exactly that scoped rule (the sudoers wildcard after
> `peer` is safe here because the agent validates keys/addresses before
> invocation and never uses a shell). Do not grant broader passwordless sudo.

```bash
sudo cp gateway-agent/nexora-gateway-agent.service.example /etc/systemd/system/nexora-gateway-agent.service
sudo systemctl daemon-reload
sudo systemctl enable --now nexora-gateway-agent
sudo journalctl -u nexora-gateway-agent -f   # expect: registered, heartbeats
curl -s https://api.example.com/health        # control plane sanity (from anywhere)
```

Effect: agent registers (outbound HTTPS), heartbeats every 30 s, polls for
operations every 2 s, syncs peers every 2 min.

## 8. Verification (test device only)

```bash
# On the VPS during a test connect from the physical Android device:
sudo wg show wg0 dump | head      # client peer appears with /32 allowed-ips
# Android: connect -> wait for CONNECTED (handshake-verified in app)
# then check exit IP on the phone browser: https://api.ipify.org
#   -> must equal the VPS public IP; DNS test via dig-on-phone/custom check
# Disconnect in app -> sudo wg show wg0 dump  (peer may remain; tunnel down)
# Revoke test device server-side -> within seconds peer disappears from dump
```

## 9. Rollback (per gateway, reversible)

```bash
sudo systemctl disable --now nexora-gateway-agent   # stop provisioning first
# revoke the agent credential via admin API, then:
sudo wg-quick down wg0                              # tunnel interface down
sudo nft flush table inet nexora                    # remove our firewall table
sudo rm /etc/sysctl.d/99-nexora.conf && sudo sysctl -p /etc/sysctl.d/99-nexora.conf
# control plane: set vpn_servers.status='draining' (or 'offline') so no new
# peers are selected; existing assignments reconcile away via sync.
```

No database schema was changed by gateway deployment itself; rollback is
host-side + credential revocation + server status.
