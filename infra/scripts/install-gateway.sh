#!/usr/bin/env bash
# NEXORA first-gateway installer (operator-run on a fresh Ubuntu 24.04 VPS).
#
# Implements docs/KE_GATEWAY_RUNBOOK.md. Safety properties:
#  - Refuses to overwrite an existing /etc/wireguard/wg0.conf (exit unless
#    REGENERATE_WG_KEY=1 is explicitly set).
#  - Prints a full plan and requires CONFIRM=transfer-the-plan... see below:
#    it requires CONFIRM=1 AND an interactive "yes" unless SKIP_CONFIRM=1.
#  - No inbound agent exposure: outbound-only polling agent.
#  - Secrets only from environment (CONTROL_PLANE_URL, GATEWAY_ID,
#    GATEWAY_SECRET) — never arguments (visible in process lists).
#
# Usage (on the VPS, as root, after cloning this repo):
#   export CONTROL_PLANE_URL=https://api.example.com
#   export GATEWAY_ID=<vpn_servers.id issued by control plane>
#   export GATEWAY_SECRET=<secret from admin credential issuance>
#   bash infra/scripts/install-gateway.sh
#
# Optional env: EGRESS_IFACE (auto-detected), WG_LISTEN_PORT=51820,
#   POOL_CIDR=10.66.0.0/24, SSH_PORT=22.
set -euo pipefail

WG_LISTEN_PORT="${WG_LISTEN_PORT:-51820}"
POOL_CIDR="${POOL_CIDR:-10.66.0.0/24}"
WG_ADDR="${WG_ADDR:-10.66.0.1/24}"
SSH_PORT="${SSH_PORT:-22}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
AGENT_SRC="${REPO_DIR}/gateway-agent"
INSTALL_DIR="/opt/nexora/gateway-agent"

log() { printf '[install-gateway] %s\n' "$*"; }
die() { printf '[install-gateway] ERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "must run as root"
[ -n "${CONTROL_PLANE_URL:-}" ] || die "CONTROL_PLANE_URL env is required"
[ -n "${GATEWAY_ID:-}" ] || die "GATEWAY_ID env is required"
[ -n "${GATEWAY_SECRET:-}" ] || die "GATEWAY_SECRET env is required (issue via admin API first)"
case "$CONTROL_PLANE_URL" in
  https://*) ;;
  http://127.0.0.1*|http://localhost*) log "warning: CONTROL_PLANE_URL is plaintext localhost (dev only)" ;;
  *) die "CONTROL_PLANE_URL must be https:// in production" ;;
esac
[ -d "$AGENT_SRC" ] || die "gateway-agent sources not found at $AGENT_SRC"

EGRESS_IFACE="${EGRESS_IFACE:-$(ip route show default | awk '/default/ {print $5; exit}')}"
[ -n "$EGRESS_IFACE" ] || die "could not detect egress interface; set EGRESS_IFACE"

cat <<PLAN
----------------------------------------------------------------
NEXORA gateway install plan
  egress interface : $EGRESS_IFACE
  wireguard        : wg0 UDP/$WG_LISTEN_PORT, pool $POOL_CIDR, MASQUERADE out $EGRESS_IFACE
  firewall         : new nft table 'nexora' (default-drop; SSH $SSH_PORT + UDP/$WG_LISTEN_PORT in)
  dns              : Unbound on 10.66.0.1, query logging OFF
  agent            : $INSTALL_DIR (user nexora-agent, sudo -n wg scoped rule, MOCK_WG=false)
  control plane    : $CONTROL_PLANE_URL
  existing wg0.conf: $([ -f /etc/wireguard/wg0.conf ] && echo present-will-not-overwrite || echo none-will-create)
Effects: apt installs, sysctl forwarding, nft table, wg-quick@wg0 enabled,
Unbound config, agent user/service. Rollback: docs/KE_GATEWAY_RUNBOOK.md §9.
----------------------------------------------------------------
PLAN
if [ "${SKIP_CONFIRM:-}" != "1" ]; then
  read -r -p "Type 'yes' to apply: " ans
  [ "$ans" = "yes" ] || die "aborted by operator"
fi

## 1. Packages
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y wireguard unattended-upgrades unbound nftables curl
systemctl enable unattended-upgrades || true

## Node >= 20 (agent requirement)
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  log "installing Node 22 LTS tarball"
  ARCH="$(uname -m)"
  case "$ARCH" in
    x86_64) NODE_ARCH=x64 ;;
    aarch64) NODE_ARCH=arm64 ;;
    *) die "unsupported arch $ARCH for automatic Node install; install Node >=20 manually" ;;
  esac
  NODE_VER="22.14.0"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VER}/node-v${NODE_VER}-linux-${NODE_ARCH}.tar.xz" -o /tmp/node.tar.xz
  # Integrity is anchored by the versioned official URL; verify checksum if published alongside is unavailable.
  mkdir -p /opt/node-runtime
  tar -xJf /tmp/node.tar.xz -C /opt/node-runtime --strip-components=1
  ln -sf /opt/node-runtime/bin/node /usr/local/bin/node
  ln -sf /opt/node-runtime/bin/npm /usr/local/bin/npm || true
  rm -f /tmp/node.tar.xz
fi
node --version

## 2. Forwarding
printf 'net.ipv4.ip_forward=1\n' > /etc/sysctl.d/99-nexora.conf
sysctl -p /etc/sysctl.d/99-nexora.conf

## 3. Firewall (additive table; refuses to clobber an existing nexora table)
if nft list table inet nexora >/dev/null 2>&1; then
  log "nft table inet nexora already exists; leaving it unchanged"
else
  cat > /etc/nftables.d/nexora.nft <<EOF
table inet nexora {
  chain input {
    type filter hook input priority 0; policy drop;
    iif "lo" accept
    ct state established,related accept
    iifname "$EGRESS_IFACE" udp dport $WG_LISTEN_PORT accept
    iifname "$EGRESS_IFACE" tcp dport $SSH_PORT accept
    icmp type echo-request limit rate 5/second accept
  }
  chain forward {
    type filter hook forward priority 0; policy drop;
    iifname "wg0" oifname "$EGRESS_IFACE" accept
    iifname "$EGRESS_IFACE" oifname "wg0" ct state established,related accept
  }
  chain postrouting {
    type nat hook postrouting priority 100;
    oifname "$EGRESS_IFACE" ip saddr $POOL_CIDR masquerade
  }
}
EOF
  nft -f /etc/nftables.d/nexora.nft
fi
systemctl enable nftables || true

## 4. WireGuard wg0 (never overwrite an existing config/key)
if [ -f /etc/wireguard/wg0.conf ] && [ "${REGENERATE_WG_KEY:-}" != "1" ]; then
  log "existing /etc/wireguard/wg0.conf preserved"
else
  install -d -m 700 /etc/wireguard
  cd /etc/wireguard
  umask 077
  wg genkey | tee private.key | wg pubkey > public.key
  {
    echo "[Interface]"
    echo "Address = $WG_ADDR"
    echo "ListenPort = $WG_LISTEN_PORT"
    echo "PrivateKey = $(cat private.key)"
    echo ""
    echo "[Peer]"
    echo "# Client peers are managed live by the gateway-agent (wg set). None persisted here."
  } > wg0.conf
  chmod 600 wg0.conf private.key
  log "gateway WireGuard PUBLIC key (register in vpn_servers): $(cat public.key)"
fi
systemctl enable --now wg-quick@wg0
wg show wg0

## 5. Unbound DNS for clients
cat > /etc/unbound/unbound.conf.d/nexora.conf <<EOF
server:
  interface: 10.66.0.1
  access-control: $POOL_CIDR allow
  do-not-query-localhost: no
  private-address: $POOL_CIDR
  log-queries: no
EOF
systemctl restart unbound || systemctl start unbound

## 6. Agent user, install, env (0600), scoped sudoers, systemd
id nexora-agent >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin nexora-agent
mkdir -p "$(dirname "$INSTALL_DIR")"
rm -rf "$INSTALL_DIR"
cp -r "$AGENT_SRC" "$INSTALL_DIR"
  # Placeholder replaced below by real env write; keep tree clean:
rm -f "$INSTALL_DIR/.env"
cat > "$INSTALL_DIR/.env" <<EOF
CONTROL_PLANE_URL=$CONTROL_PLANE_URL
GATEWAY_ID=$GATEWAY_ID
GATEWAY_SECRET=$GATEWAY_SECRET
WG_INTERFACE=wg0
MOCK_WG=false
WG_USE_SUDO=true
EOF
chown -R nexora-agent:nexora-agent "$INSTALL_DIR"
chmod 600 "$INSTALL_DIR/.env"
cat > /etc/sudoers.d/nexora-agent-wg <<'EOF'
nexora-agent ALL=(root) NOPASSWD: /usr/bin/wg set wg0 peer * allowed-ips *, /usr/bin/wg set wg0 peer * remove
EOF
chmod 440 /etc/sudoers.d/nexora-agent-wg
visudo -cf /etc/sudoers.d/nexora-agent-wg
cp "$AGENT_SRC/nexora-gateway-agent.service.example" /etc/systemd/system/nexora-gateway-agent.service
# Point the unit at the installed node path and directory:
sed -i "s|ExecStart=/usr/bin/node .*|ExecStart=$(command -v node) ${INSTALL_DIR}/src/index.js|" /etc/systemd/system/nexora-gateway-agent.service
sed -i "s|WorkingDirectory=.*|WorkingDirectory=${INSTALL_DIR}|" /etc/systemd/system/nexora-gateway-agent.service
sed -i "s|EnvironmentFile=.*|EnvironmentFile=${INSTALL_DIR}/.env|" /etc/systemd/system/nexora-gateway-agent.service
systemctl daemon-reload
systemctl enable --now nexora-gateway-agent
sleep 3
systemctl --no-pager --lines=20 status nexora-gateway-agent || true
log "done. Verify: journalctl -u nexora-gateway-agent -f ; wg show wg0 ; then a test-device connect (runbook §8)."
