# KE First-Gateway Deployment Checklist (manual — do not automate)

Scope: **one** Kenya gateway, test users only, until physical-device
validation passes. Source contract: `docs/GATEWAY_AGENT_CONTRACT.md`.
Agent runbook: `gateway-agent/README.md`. Validation evidence:
`M3_7_VALIDATION_REPORT.md`.

## 0. Preconditions (control plane)

- [ ] MySQL **8.0** provisioned; `npm run migrate` succeeded (all of
      0001–0008). Note the auth-plugin/TLS choice in `docs/DEPLOY_MYSQL.md`.
- [ ] Backend deployed with `GATEWAY_PROVISIONING_MODE=agent` (default) once
      the agent is online; before that, temporarily `template` is acceptable
      for non-VPN features only.
- [ ] Reverse proxy terminates HTTPS for the API; agent `CONTROL_PLANE_URL`
      is the public HTTPS URL (plain HTTP only acceptable on localhost/VPC).
- [ ] Admin account created and role set (`role='admin'`) for credential
      issuance; admin credentials held by an operator, not in the app build.

## 1. VPS hardening (Ubuntu host)

- [ ] Non-root sudo user; SSH key-only login; password auth off.
- [ ] `unattended-upgrades` enabled; firewall default-deny inbound.
- [ ] Inbound allow: SSH (operator source if possible), **UDP/51820 only**.
      No other inbound ports — the agent needs none (outbound pull model).
- [ ] Outbound allow: DNS/NTP/package repos + TCP/443 to the control plane.
- [ ] `nexora-agent` system user created (no login shell required).

## 2. WireGuard gateway (`wg0`)

- [ ] `wg genkey` **on the host**; private key only in
      `/etc/wireguard/wg0.conf` (0600, root). Never transmit it anywhere.
- [ ] `wg0.conf`: `Address = 10.66.0.1/24`, `ListenPort = 51820`,
      `DNS = 10.66.0.1` for clients is delivered by the control plane;
      host resolver for the gateway itself may be a public resolver.
- [ ] Kernel forwarding on (`net.ipv4.ip_forward=1`; IPv6 per product
      decision — clients receive `::/0` in AllowedIPs, so either route IPv6
      NAT66 or remove IPv6 from client config deliberately).
- [ ] NAT (nftables/iptables): MASQUERADE `10.66.0.0/24` out the egress iface.
- [ ] DNS for clients: run Unbound (or equivalent) bound to `10.66.0.1`,
      no query logging (product privacy rule).
- [ ] `systemctl enable wg-quick@wg0`; `wg show wg0` sanity check.
- [ ] Record gateway **public** key, public IP, port 51820.

## 3. Control-plane registration

- [ ] Location row exists (KE/Nairobi seeded by migration 0002).
- [ ] `vpn_servers` row: `status='active'`, `wg_public_key`, `public_ip`,
      `wg_port=51820`, `wg_interface='wg0'`,
      `address_pool_cidr='10.66.0.0/24'`, `capacity_score>=70`
      (everyday mode needs ≥70; fortress ≥90).
- [ ] Issue credential: `POST /api/v1/admin/gateways/:serverId/credentials`
      (admin JWT). Store the returned secret **once** into the agent env.

## 4. Agent installation

- [ ] Install `gateway-agent/` to `/opt/nexora/gateway-agent` (Node ≥20).
- [ ] `.env` mode **0600**, owned by the agent user (or root:agent 0640);
      `MOCK_WG=false`, `CONTROL_PLANE_URL=https://…`, `GATEWAY_ID`,
      `GATEWAY_SECRET`, `WG_INTERFACE=wg0`.
- [ ] Least-privilege `wg` execution: scoped sudoers for exactly
      `wg set wg0 peer …` (preferred) — the agent must not gain a general shell.
- [ ] systemd unit from `nexora-gateway-agent.service.example`, enabled.
- [ ] Logs: journald (default rotation) — cap with
      `SystemMaxUse=200M` in `/etc/systemd/journald.conf.d/`; never log
      secrets (agent code does not; verify after first start).

## 5. Verification (before any user traffic)

- [ ] Agent logs `registered`; `vpn_servers.last_agent_seen_at` fresh;
      admin assignment/operation views populate.
- [ ] `GET /operations/next` flow: test device registration (PoP) →
      Connect → assignment `ACTIVE` only after agent ack; config endpoint
      matches this gateway's IP:51820 and public key.
- [ ] **Physical Android device**: tunnel up, traffic exits from the KE
      gateway IP, DNS resolves via `10.66.0.1`, disconnect actually tears
      the tunnel down (regression-fixed in M3.7), reconnect works.
- [ ] Revoke the test device → peer disappears (`wg show wg0 dump` empty of
      that pubkey), reconnect blocked, same-key re-registration blocked.
- [ ] Agent restart: sync reports actual peers; no duplicates created.
- [ ] Kill/restart control plane mid-provision: operations resume or expire
      safely; no address double-allocation (check `gateway_peer_assignments`).

## 6. Go / no-go gate for user traffic

- [ ] All §5 checks pass on the physical device (record date/device/Android
      version/build here in the validation report addendum).
- [ ] Credential rotation rehearsed once (issue new → restart agent →
      revoke old; old secret 401s).
- [ ] Backup taken: MySQL dump + `vpn_servers`/credential metadata
      (secrets themselves live only on the gateway env).
- [ ] Monitoring: alert on `last_agent_seen_at` staleness > 10 min and on
      assignment `UNKNOWN/FAILED` spikes.

Until §5–§6 pass: **test users only on this gateway.** DE/US gateways follow
the same checklist after KE is proven.
