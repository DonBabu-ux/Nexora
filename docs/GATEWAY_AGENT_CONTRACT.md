# Kenya Konnect Gateway-Agent Contract — v1

Status: M3 local implementation. Mocked WireGuard driver is used for local
tests; a real tunnel is **not** claimed until validated on a provisioned
gateway + physical Android device (M3.6).

## 1. Architecture and trust boundaries

```text
React Native Android
        |  HTTPS (user JWT)
        v
Kenya Konnect Control Plane (Node.js/Express, MySQL)   <- never carries VPN traffic
        |  DB-backed operation queue (gateway_operations)
        v
Gateway Agent (on the gateway host, pull model)
        |  signed pull / signed ack over HTTPS, agent-initiated connections only
        v
WireGuard interface wg0 (restricted local operations only)
```

Design choices:

- **Pull model.** The agent initiates all connections to the control plane
  and polls for work. No inbound agent port, no SSH, and no command execution
  endpoint exist on the gateway. This works behind NAT/firewalls and removes
  the largest attack surface of a push/RPC design.
- **No arbitrary commands.** The control plane only ever queues two operation
  types, `PROVISION_PEER` and `REVOKE_PEER`, with a validated payload
  (public key + one `/32` allowed IP + the gateway's configured interface).
  The agent applies them with fixed argument lists (`wg set <iface> peer
  <pubkey> allowed-ips <ip>/32` / `... remove`) via `execFile` — never a
  shell, never string interpolation of user input.
- **No private keys.** Client WireGuard private keys never leave the device.
  Gateway private keys stay on the gateway (`wg0.conf` / runtime only) and
  are never sent to, or stored by, the control plane.
- **Gateway identity comes from the credential, never from the body.** Every
  agent request is authenticated with a per-gateway credential; the server
  derives the gateway (vpn_servers row) from the verified credential. A
  `gatewayId` field in a body is ignored for authorization.

## 2. Transport and authentication (all agent endpoints)

Base path: `/api/v1/gateway-agent/v1` (also carries `contractVersion: "1"`).

Per-gateway credential lifecycle (admin-only, `backend/src/routes/gateways.routes.js`):

- `POST /api/v1/admin/gateways/:serverId/credentials` — creates a credential.
  The raw secret is returned **once** in the response and shown to the
  operator for placement in the agent's environment. The database stores
  only `sha256(secret)` (`gateway_agent_credentials.secret_hash`).
  Multiple credentials may be active at once to allow rotation without
  downtime; revoke individually.
- `GET  /api/v1/admin/gateways/:serverId/credentials` — metadata only
  (id, status, created/revoked/last-used). Never any secret material.
- `POST /api/v1/admin/gateways/:serverId/credentials/:credentialId/revoke`

Signing (shared algorithm implemented in
`backend/src/utils/gatewaySigning.js` and `gateway-agent/src/signing.js`):

```text
signingKey  = sha256_hex(secret)                      # hex string, used as HMAC key bytes
canonical   = METHOD "\n" PATH "\n" TIMESTAMP "\n" NONCE "\n" sha256_hex(rawBody)
signature   = HMAC-SHA256_hex(signingKey, canonical)  # hex
```

Headers on every request:

| Header | Meaning |
|---|---|
| `x-nexora-gateway-id` | vpn_servers.id this credential belongs to |
| `x-nexora-timestamp` | Unix seconds; server allows ±300 s skew |
| `x-nexora-nonce` | Random, single-use (≥16 chars); stored hashed server-side |
| `x-nexora-signature` | Hex HMAC as above |
| `x-nexora-contract-version` | `1` |

Replay protection: each nonce hash is inserted into
`gateway_request_nonces` under a unique `(server_id, nonce_hash)` constraint;
a second use is rejected with `401 REPLAY_DETECTED` even across restarts and
multiple control-plane instances. Expired nonces are swept by the job.

Note on `sha256(secret)`: secret hashes are stored at rest, and the hash
itself is the HMAC key, so the hash column must be treated as credential
material (database access is already fully trusted-equivalent in this
system). Rotation/revocation limits exposure.

The server verifies signatures over the **exact raw request body bytes**
(captured in `backend/src/index.js` for this path prefix), not over a
re-serialized JSON object.

## 3. Operations

Every HTTP message is an operation. Agent-initiated reports
(`REGISTER_GATEWAY`, `HEARTBEAT`, `SYNC_PEERS`, `REPORT_STATUS`) are signed
requests handled immediately; queued jobs (`PROVISION_PEER`, `REVOKE_PEER`)
are persisted rows in `gateway_operations` and pulled by the agent.

Common envelope rules for queued operations (returned by the pull endpoint):

```json
{
  "operationId": "<ULID>",
  "type": "PROVISION_PEER",
  "contractVersion": "1",
  "gatewayId": "<vpn_servers.id>",
  "issuedAt": "2026-12-10T00:00:00.000Z",
  "expiresAt": "2026-12-10T00:10:00.000Z",
  "payload": { "publicKey": "…44 chars…", "tunnelAddress": "10.66.0.2/32", "wgInterface": "wg0" }
}
```

### 3.1 `REGISTER_GATEWAY` — `POST /register`

Agent → control plane, after boot. Body:
`{agentVersion, wgInterface, addressPoolCidr?}`. Server records agent
version/interface/(pool if supplied)/`last_agent_seen_at` on the gateway row.
Response: `{gatewayId, contractVersion, wgInterface, addressPoolCidr}`.

### 3.2 `HEARTBEAT` — `POST /heartbeat`

Body: `{agentVersion, wgInterface, interfaceUp, peerCount, metrics?{cpuPct, memPct}}`.
Server updates `last_agent_seen_at`/`agent_status`, appends a
`gateway_agent_heartbeats` row, and a `vpn_server_health` row when metrics are
present. Gateway eligibility for new connections requires a heartbeat fresher
than `GATEWAY_HEARTBEAT_MAX_AGE_SECONDS` (default 120 s).

### 3.3 `PROVISION_PEER` / `REVOKE_PEER` — pull + ack

- `GET /operations/next` — atomically claims the oldest `PENDING` operation
  for this gateway (`PENDING → DISPATCHED`, `attempts++`) and returns the
  envelope, or `{operation: null}` when idle.
- The agent validates the envelope (own gateway id, contract version,
  unexpired, payload schema, **no private-key field**, interface equals its
  own configured interface) and applies it idempotently locally.
- `POST /operations/:operationId/ack` body:
  `{result: "SUCCEEDED"|"FAILED", errorCode?, errorMessage?}` (message
  truncated to 256 chars, treated as untrusted text).
- Duplicate acks are idempotent: re-acking a terminal operation returns the
  recorded outcome with `{duplicate: true}` instead of erroring or
  double-applying.
- An ack for an operation belonging to another gateway is rejected
  (`403 OPERATION_NOT_OWNED`); unknown ids return 404.

### 3.4 `SYNC_PEERS` — `POST /sync`

Body: `{wgInterface, peers: [{publicKey, allowedIps: ["10.66.0.2/32"]}]}` —
the agent's actual WireGuard peer list. The server reconciles (see §5),
records a `gateway_sync_runs` row, and queues repair operations. Unknown
peers with no assignment are **reported, never auto-removed** (they may be
locally administered infrastructure peers).

### 3.5 `REPORT_STATUS` — `POST /status`

Heartbeat semantics plus optional `peers` (if present, also runs sync).

## 4. Peer lifecycle state machine

`gateway_peer_assignments.status`:

```text
PENDING ──dispatch──> PROVISIONING ──ack SUCCEEDED──> ACTIVE
   │                      │  ▲                            │
   │ expire/timeout       │  │ sync finds peer present    │ device revoked
   v                      v  │                            v
 FAILED                 UNKNOWN ────────────────────> REVOKING ──ack──> REVOKED
   ▲                      │ sync finds peer missing        ▲
   └────── ack FAILED ────┘ (re-provision queued)          │
                              REVOKED ──sync finds peer──┘ (repair queued)
```

- `PENDING`: row + operation created, not yet pulled by an agent.
- `PROVISIONING`: agent pulled the operation, no ack yet.
- `ACTIVE`: agent acknowledged success. **Only now** may the control plane
  return a usable tunnel config to the client.
- `FAILED`: agent acknowledged failure, or retries exhausted before dispatch.
  Address/key slots are released (generated unique columns ignore terminal
  states).
- `UNKNOWN`: dispatched operation timed out or expired — actual state is
  unconfirmed. Sync resolves it in either direction.
- `REVOKING` / `REVOKED`: as labelled; revocation is retry-safe and
  idempotent on the agent (removing an absent peer succeeds).

`gateway_operations.status`: `PENDING → DISPATCHED → SUCCEEDED|FAILED`, or
`→ EXPIRED` when a queued operation passes `expires_at` unclaimed.
Dispatched-but-unacked operations are returned to `PENDING` by the sweep job
until `GATEWAY_MAX_ATTEMPTS`, then fail the assignment.

## 5. Reconciliation rules (desired vs actual)

Desired state = assignments in `PENDING/PROVISIONING/ACTIVE/UNKNOWN` for the
gateway. On each sync:

| Finding | Action |
|---|---|
| Desired `UNKNOWN` peer present with expected `/32` | Promote to `ACTIVE` |
| Desired `ACTIVE` peer missing | Re-queue `PROVISION_PEER`, status → `PROVISIONING` |
| Desired `PENDING/PROVISIONING` missing | Nothing (operation already queued/dispatched) |
| `REVOKING` peer still present | Ensure a `REVOKE_PEER` operation is queued |
| `REVOKED` peer present (DB/agent mismatch) | Status → `REVOKING`, queue revoke |
| Actual peer with no assignment | Report in sync run only; never auto-delete |

Reconnect is also reconciling: requesting a connection for a device with an
existing non-terminal assignment reuses that assignment (and gateway) instead
of allocating a second address.

## 6. Connection integration

`POST /api/v1/connections/connect` (authenticated user, M2 checks first:
device owned by user, active, `clientPublicKey` equals the registered key):

1. Reuse existing non-terminal assignment if present; wait for `ACTIVE`.
2. Otherwise select an eligible gateway: `status='active'`, WireGuard public
   key configured, an **active agent credential**, and a **fresh heartbeat**.
3. Allocate a free address from that gateway's pool
   (`vpn_servers.address_pool_cidr`, default `10.66.0.0/24`; `.1` is the
   gateway/DNS, host addresses from `.2` upward) inside a transaction;
   generated unique columns `(server_id, tunnel_address)` and
   `(server_id, public_key)` over non-terminal assignments make duplicates
   impossible at the DB level.
4. Queue `PROVISION_PEER`; wait for ack up to
   `GATEWAY_PROVISION_TIMEOUT_MS` (default 15 s, agent poll ≈2 s).
5. On `SUCCEEDED` only: mark session `active` and return the WireGuard config
   template (client inserts its own private key locally, as before).
6. On `FAILED`: descriptive `502 GATEWAY_PROVISIONING_FAILED`; the address
   slot is released. On timeout: `503 PROVISIONING_TIMEOUT`; the assignment
   stays `PROVISIONING/UNKNOWN` for reconciliation and the next connect
   retries the same assignment. No fake success in any path.

`GATEWAY_PROVISIONING_MODE=template` restores the pre-M3 behaviour (config
template from a configured server row, no agent call) for migration of
existing deployments. It is a dev/migration aid — agent mode is the default —
and must not be used in production.

Device revocation (`POST /api/v1/devices/:id/revoke`) now also moves any
non-terminal assignments to `REVOKING` and queues `REVOKE_PEER` operations in
the same transaction. Offline gateways simply retain `REVOKING` until the
agent returns; a revoked device is already blocked from new connections by the
M2 device-status check.

## 7. Database (MySQL, migration `0008_gateway_agent.sql`)

Additive only; no existing tables altered destructively.

- `vpn_servers` += `wg_interface` (default `wg0`), `address_pool_cidr`
  (default `10.66.0.0/24`), `agent_version`, `agent_status`
  (`unknown|online|offline`), `last_agent_seen_at`.
- `gateway_agent_credentials`: per-gateway signing credentials (hash only).
- `gateway_operations`: queued/durable provisioning jobs with attempts/expiry.
- `gateway_peer_assignments`: peer lifecycle + generated unique slots:
  `active_address_slot` = `server_id:tunnel_address` while non-terminal,
  `active_key_slot` = `server_id:public_key` while non-terminal.
- `gateway_sync_runs`: reconciliation audit trail.
- `gateway_agent_heartbeats`: heartbeat history (freshness itself is tracked
  on `vpn_servers.last_agent_seen_at` + `vpn_server_health`).
- `gateway_request_nonces`: replay-protection store.

Existing `gateway_assignments` (multi-hop entry/exit, M5/M6) is a different
concept and is left untouched.

## 8. Configuration

Control plane (`backend/.env.example`):

| Variable | Default | Meaning |
|---|---|---|
| `GATEWAY_PROVISIONING_MODE` | `agent` | `agent` or legacy `template` |
| `GATEWAY_PROVISION_TIMEOUT_MS` | `15000` | Max wait for provisioning ack per connect |
| `GATEWAY_PROVISION_POLL_MS` | `500` | Status poll interval while waiting |
| `GATEWAY_HEARTBEAT_MAX_AGE_SECONDS` | `120` | Freshness required for eligibility |
| `GATEWAY_OPERATION_TTL_SECONDS` | `600` | Queued operation expiry |
| `GATEWAY_DISPATCH_TIMEOUT_MS` | `60000` | Pulled-but-unacked timeout before retry |
| `GATEWAY_MAX_ATTEMPTS` | `5` | Max dispatches before FAILED/UNKNOWN |
| `GATEWAY_PROVISIONING_JOB_ENABLED` | `true` | Background sweep (timeouts, expiries, nonce cleanup) |

Agent (`gateway-agent/.env.example`): `CONTROL_PLANE_URL`, `GATEWAY_ID`,
`GATEWAY_SECRET`, `WG_INTERFACE`, `MOCK_WG` (local testing only),
`POLL_INTERVAL_MS`, `HEARTBEAT_INTERVAL_MS`, `SYNC_INTERVAL_MS`.

## 9. Error codes (agent + provisioning surface)

`401 GATEWAY_UNAUTHENTICATED`, `401 REPLAY_DETECTED`,
`403 OPERATION_NOT_OWNED`, `404 OPERATION_NOT_FOUND`,
`503 GATEWAY_AGENT_UNAVAILABLE`, `503 PROVISIONING_TIMEOUT`,
`502 GATEWAY_PROVISIONING_FAILED`, `409 PEER_ROTATION_IN_PROGRESS`,
`503 NO_FREE_TUNNEL_ADDRESS`, `503 GATEWAY_NOT_CONFIGURED`.

## 10. Security checklist carried forward

- [ ] Android Keystore-backed private-key storage (M2 limitation; before production).
- [ ] Nonce store: move in-memory registration nonces to Redis/shared atomic
      store before running multiple backend instances (agent nonces are
      already DB-backed).
- [ ] Rate-limit agent endpoints per gateway in deployment (reverse proxy).
- [ ] Rotate gateway credentials on schedule; secrets only in gateway env/KMS.
