# Kenya Konnect Gateway Agent

Runs on a WireGuard gateway host. It polls the Kenya Konnect control plane for
signed provisioning operations, applies them to the local `wg0` interface
with restricted, fixed-argument `wg` invocations, acknowledges results, and
periodically reports heartbeat + actual peer state for reconciliation.

**Contract:** `../docs/GATEWAY_AGENT_CONTRACT.md` (v1). Read it first.

Security properties:

- Outbound-only connections (pull model). No listening socket, no SSH, no
  command-execution endpoint.
- Every request is HMAC-signed with a per-gateway secret; the control plane
  derives the gateway identity from the verified credential, never from a
  request body.
- Operations are validated before any local action: own gateway id, contract
  version, unexpired, exact payload schema (`publicKey`, one `/32`
  `tunnelAddress`, own `wgInterface`). Private-key fields and any other
  unexpected fields are refused.
- Private WireGuard keys never leave the gateway. No shell is ever invoked;
  `wg` is called with argument arrays.

## Local development (mocked WireGuard)

```bash
# 1) Control plane with MySQL (repo root docker-compose provides db+redis+api,
#    or run backend/ directly against your MySQL after: npm run migrate)
#    Migrations must include 0008_gateway_agent.sql.

# 2) Create a gateway row + credential (admin JWT required):
#    - Insert location/server rows in vpn_servers (status='active',
#      wg_public_key set, wg_port 51820, address_pool_cidr '10.66.0.0/24').
#    - POST /api/v1/admin/gateways/:serverId/credentials  -> {secret} (shown once)

# 3) Run this agent against the mock driver:
cd gateway-agent
cp .env.example .env   # set CONTROL_PLANE_URL, GATEWAY_ID, GATEWAY_SECRET, MOCK_WG=true
npm test               # unit tests (mocked driver)
npm start
```

With `MOCK_WG=true` peers exist only in memory; this validates the
control-plane contract, **not** a real tunnel. Then, from a signed-in app
session, `POST /api/v1/connections/connect` should return only after the
agent acknowledges provisioning (`provision.status = "ACTIVE"`).

## Real gateway deployment (M3.6 checklist — manual, not automated)

Do not do this from the app/API; it is a one-time operator procedure per VPS.

1. Provision an Ubuntu VPS; create the `nexora-agent` system user.
2. Install WireGuard + Node.js ≥ 20. Create `wg0`:
   - Generate the gateway keypair **on the host**; keep the private key in
     `/etc/wireguard/wg0.conf` (mode 0600, owned by root). Never copy it anywhere else.
   - `Address = 10.66.0.1/24`, `ListenPort = 51820`, the chosen DNS resolver.
   - Enable forwarding (`net.ipv4.ip_forward=1`, IPv6 as applicable) and add
     NAT/firewall rules for the pool (e.g. `iptables/nft` MASQUERADE on the
     egress interface) and firewall rules allowing UDP/51820 only.
   - Register the server's **public** key + public IP in `vpn_servers`.
3. Least-privilege execution: run the agent as `nexora-agent` with permission
   to run only the exact `wg set wg0 peer …` operations (scoped sudoers) — or
   as root via a hardened systemd unit if your threat model accepts it.
   The agent needs no other privileges: no shell, no Docker, no writing
   `wg0.conf` at runtime (peers are applied live with `wg set`).
4. Install this directory, create `.env` (mode 0600) with
   `CONTROL_PLANE_URL=https://<control-plane>`, `GATEWAY_ID`, `GATEWAY_SECRET`
   (issued by an admin), `WG_INTERFACE=wg0`, `MOCK_WG=false`.
5. Install the example unit (`nexora-gateway-agent.service.example`) adjusted
   to your paths, `systemctl enable --now nexora-gateway-agent`.
6. Verify end-to-end **before** marking the gateway `active` for users:
   register/heartbeat visible in admin gateway views, provision a test
   device, connect from a physical Android device, confirm traffic exits
   from the gateway IP and DNS/IPv6 behaviour is as intended.
7. Rotate credentials on schedule (`POST .../credentials`, update env,
   restart agent, revoke the old credential).

The agent survives restarts: on boot it re-registers, reports actual peers
via sync, and the control plane re-queues anything missing or extraneous.

## Operations notes (M3.7)

- **Env file:** `.env` holds `GATEWAY_SECRET` — file mode `0600` owned by the
  agent user (or `0640` root:agent for the systemd `EnvironmentFile` pattern).
  Never commit it, never paste it into tickets/logs.
- **Firewall:** the agent needs **no inbound ports**. Allow outbound
  TCP/443 to the control plane (plus DNS/NTP/OS updates). WireGuard itself
  needs inbound UDP/51820.
- **Logs:** the agent logs to stdout/journald only (operation ids, types,
  results — never secrets, signatures, or peer payloads). Journald rotation
  is built in; cap it with `SystemMaxUse=200M` under
  `/etc/systemd/journald.conf.d/nexora.conf` if the host is small. If you
  redirect stdout to a file instead, add a logrotate stanza
  (`daily, rotate 7, compress, missingok`).
- **Restart behaviour:** safe at any point. A pulled-but-unacked operation
  times out server-side and is re-queued; re-applying is idempotent, and
  the startup sync reconciles actual `wg0` peers with desired state.
