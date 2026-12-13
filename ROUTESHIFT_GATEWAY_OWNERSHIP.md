# ROUTESHIFT — GATEWAY OWNERSHIP & AUTHORIZATION

> **Capability:** RouteShift (Kenya Konnect intelligent routing)
> **Model:** Hybrid, managed-first — Kenya Konnect-managed gateways by default;
> user-owned private gateways for advanced users.
> **Status:** implemented in code (migration `0010`, ownership service/routes,
> agent enrolment bootstrap) and unit-tested with mocked gateways. A real
> user-controlled gateway hardware test is still required before opening
> registration to users.
> **Related:** `ROUTESHIFT_ARCHITECTURE.md`, `ROUTESHIFT_IMPLEMENTATION_ROADMAP.md`
> (Phase 4 contains the proposed migration), `ROUTESHIFT_SECURITY_REQUIREMENTS.md`,
> `docs/GATEWAY_AGENT_CONTRACT.md`.

---

## 1. Definitions

| Term | Meaning |
|---|---|
| **Managed gateway** | A `vpn_servers` row operated by Kenya Konnect (owned, rented, or partner-operated) and visible to eligible users as a Kenya Konnect location. |
| **Private gateway** | A `vpn_servers` row registered by an authenticated user for infrastructure **that user controls**, usable only by that user (initially). |
| **Owner** | The `vpn_users` account that registered a private gateway and proved control of its agent. |
| **Operator / admin** | Existing backend roles (`support < operator < admin` in `backend/src/middleware/admin.js`). Operators manage managed gateways and health; admins issue/revoke agent credentials. |
| **Gateway agent** | The existing pull-model agent on the gateway host. Private gateways run the **same** agent and contract; there is no second agent. |
| **Enrolment** | The one-time, expiring process that binds a gateway row to an owner and issues its first agent credential. |
| **Verified** | Enrolment completed **and** the control plane has observed the agent with the claimed WireGuard public key/interface, heartbeating and syncing. “Verified” means *control was demonstrated at enrolment and health is currently observed* — not a guarantee about the host's ISP, physical location, or future behaviour. |

Non-goals for the first private-gateway release: sharing a private gateway with
other users, selling gateway capacity, registering gateways the user does not
control, and inbound SSH/command access. None of those exist implicitly.

---

## 2. Baseline before Phase 4 (historical)

> Phase 4 has since implemented §§3–5 in code. This section is preserved as
> the pre-implementation baseline for traceability.

| Capability | Today |
|---|---|
| Gateway rows | `vpn_servers` (location, hostname, public IP, WireGuard public key/port, status, `capacity_score`, plus M3 agent columns). **No owner field.** |
| Who can create gateways | Nobody via API. Rows are seeded/maintained out-of-band; `serverSchema` exists in `servers.service.js` but no create route uses it for self-service. |
| Who can issue agent credentials | **Admin only** (`POST /api/v1/admin/gateways/:serverId/credentials`); secret shown once, hash stored. Operators can list metadata. |
| Who can see gateways | Any authenticated user (`GET /api/v1/servers`, `/recommended`, `/locations`). Guests make no calls. |
| Who can assign arbitrary servers | **Gap:** `POST /api/v1/servers/assign` lets any authenticated user insert a `gateway_assignments` row for arbitrary `entryServerId`/`exitServerId` after a device-ownership check. It does not validate server eligibility or ownership. The agent connect path does not consume `gateway_assignments`, but this endpoint must be hardened before private gateways exist (see §7). |
| Connect path | `connections.service.js`: owned+active device, exact registered WireGuard key, agent-eligible gateway (active + WG key + active credential + fresh heartbeat ≤120 s), durable provision → ack → config. |
| Device revocation | Revokes sessions bound to the device and queues `REVOKE_PEER` per assignment in the same transaction. |

Because there is no ownership column, **any** authorization design that relies
on “the owner of this gateway” is unimplemented today. Nothing below should be
described as working until Phase 4 ships.

---

## 3. Ownership data model (proposed, additive)

Keep private gateways as `vpn_servers` rows so the provisioning lifecycle,
agent contract, health, and reconciliation are reused unchanged. Add columns
via a new migration (`0010_*`, full DDL in the roadmap Phase 4):

```sql
ownership_type      ENUM('managed','private') NOT NULL DEFAULT 'managed'
owner_user_id       CHAR(26) NULL                 -- FK vpn_users, private only
visibility          ENUM('public','owner_only') NOT NULL DEFAULT 'public'
display_name        VARCHAR(128) NULL             -- e.g. "My Private Gateway"
registration_status ENUM('pending_verification','verified','suspended','revoked')
                    NOT NULL DEFAULT 'verified'   -- managed rows are born verified
verified_at         TIMESTAMP NULL
suspended_at        TIMESTAMP NULL
revoked_at          TIMESTAMP NULL
```

Integrity rules (DB CHECK + service validation, defence in depth):

```text
(managed)  => owner_user_id IS NULL AND visibility = 'public'
(private)  => owner_user_id IS NOT NULL AND visibility = 'owner_only'   (initial release)
registration_status = 'revoked' is terminal; suspended/revoked clear on no transitions back without re-enrolment
```

Indexes: `(owner_user_id, registration_status)`, `(ownership_type, status)`.

Separate enrolment table (raw secrets are never stored):

```sql
gateway_enrollments(
  id, gateway_id FK, owner_user_id FK,
  token_hash CHAR(64) UNIQUE,          -- sha256(one-time enrolment secret)
  agent_public_key VARCHAR(128) NULL,  -- Ed25519 public key claimed at enrolment (b64)
  status ENUM('pending','consumed','expired','revoked'),
  expires_at, consumed_at, created_at
)
```

Ownership-relevant changes (create, suspend, revoke, credential issue/revoke,
verify) are written to the existing `security_audit_logs` via the same
`auditLog` helper used for credential lifecycle events.

Migration safety: existing rows become `managed / owner NULL / public /
verified` by defaults — **no backfill, no data loss**. MySQL 8 CHECK
constraints are enforced from 8.0.16; the service layer must not rely on the
CHECK alone.

---

## 4. Enrolment and proof of control (proposed flow)

Goal: a user can register only infrastructure whose agent they control. The
flow proves control of the **agent configuration and gateway host software**;
it does not prove legal ownership of an IP block, ISP account, or building.

1. **Create (authenticated user).** `POST /api/v1/gateways/private` with
   display name, claimed location (country/city or an existing location row),
   hostname/public IP, WireGuard public key, port, interface, address pool.
   Server creates the row as `private / pending_verification`, a
   `gateway_enrollments` row (32+ byte random secret, **hash stored**, shown
   once, TTL ≤ 30 min, single-use), and returns enrolment instructions.
   Rate-limited per user; strict Zod schemas (`WG_KEY_RE`, CIDR `/16`–`/30`,
   interface regex) reuse `gateway.validator.js` rules.
2. **Install agent.** User installs the existing agent on their host with
   `GATEWAY_ID` + a bootstrap environment. The agent generates (or is given) an
   Ed25519 **enrolment keypair**; only the public key is ever sent.
3. **Exchange (HTTPS only).** `POST /api/v1/gateway-agent/v1/enrol` presents
   the one-time secret + `agentPublicKey` + a signature over
   `gatewayId ‖ tokenId ‖ serverNonce` with the enrolment private key, plus the
   agent's self-report (version, interface, pool, **observed WireGuard public
   key** from `wg show`). Server verifies: token hash + expiry + single-use,
   signature, claimed WG public key == reported WG public key, pool/interface
   sanity. On success it consumes the token, issues the long-lived agent
   credential through the existing credential mechanism (secret returned
   **once** over this TLS connection), and marks enrolment `consumed`.
   HTTP enrolment is refused outside loopback dev (see security requirements).
4. **Observe.** The agent begins the normal signed register/heartbeat/sync
   loop under its new credential. The gateway becomes `verified` only after
   the control plane observes: signed register, a fresh heartbeat with
   `interfaceUp`, and a sync report whose interface matches. Until then it is
   `pending_verification` and **never selectable**.
5. **Optional operator approval.** Until the flow has operational history, an
   operator may require manual approval before a private gateway becomes
   selectable even after technical verification. This is a policy flag, not a
   second code path.

Failure handling: expired/reused token → generic enrolment failure (no oracle
about which check failed); mismatched WG public key → gateway stays pending
and the mismatch is audit-logged; deregistration by the owner revokes the
gateway (§6).

What this does **not** prove: that the host's upstream ISP is who the user
claims, that the claimed city/country is geographically true (geolocation is
approximate), or that the host will stay honest later. Health, sync, and
revocation are the ongoing controls; location labels for private gateways must
be presented as owner-supplied.

---

## 5. Authorization rules

### 5.1 Visibility

| Actor | Managed gateways | Own private gateways | Other users' private gateways |
|---|---|---|---|
| Guest (local session) | No API calls at all | — | — |
| Authenticated user | Catalogue (eligible subset for selection; full active inventory may be listed with honest agent-online state) | Own rows in any registration state, labelled with that state | **Never listed.** Direct ID access returns **404** (existence hiding), not 403. |
| Owner | as user | Own rows + enrolment/health/assignment views scoped to devices they own | 404 |
| Operator | Manage (create/edit/drain), view health/assignments/operations | View metadata/health for oversight; suspend for abuse | Metadata only; no peer payloads beyond existing operator views |
| Admin | + issue/revoke credentials (existing rule) | + force-revoke, override suspension | Oversight only |
| Gateway agent | Only its own `serverId` (credential-derived) | Same | Nothing |

### 5.2 Selection and use

A gateway may carry a new connection **only if all** hold at selection time:

```text
status = 'active' AND location active AND wg_public_key present
AND active agent credential AND heartbeat fresh (default ≤120 s)
AND registration_status = 'verified' AND NOT suspended/revoked
AND ( managed  => caller is an authenticated user meeting plan/mode policy
      private  => caller owns the gateway AND owns the connecting device )
AND connect-time device checks pass (owned, active, exact registered key)
```

- Explicit selection (`gatewayId` / ownership preference) is validated by the
  same predicate; an ineligible explicit choice fails closed with a
  descriptive error — it never silently falls back to a different owner's
  gateway.
- Automatic recommendation may only ever return managed gateways or the
  caller's **own** verified private gateways, per explicit user preference.
- Sharing a private gateway with another account is out of scope for the
  first release. If ever needed, it requires a separate grants table
  (`gateway_access_grants`) with owner + grantee + expiry + revoke — not a
  visibility flag flip.

### 5.3 Credential authority

- First credential: issued by the enrolment exchange (§4) scoped to that
  gateway; for managed gateways, still admin-issued as today.
- Rotation: owner may rotate their own private gateway's credential (old
  secret shown once at creation; rotation creates a new active credential,
  owner revokes the old after the agent is updated). Multiple active
  credentials are already supported by design.
- Admins may revoke any credential; revoking the last active credential makes
  the gateway ineligible (connect fails `GATEWAY_AGENT_UNAVAILABLE`) but does
  not delete historical assignments/health.
- Operators may list credential metadata (existing behaviour); the raw secret
  is never listable.

---

## 6. Lifecycle: suspend, revoke, deregister

```text
pending_verification ──observed healthy──► verified ──owner/operator──► suspended
        │                                    │  ▲                          │
        └──────────── owner deregister ──────┴──┴──── owner/admin ─────────┴──► revoked (terminal)
```

- **Suspend (owner, operator, admin):** `registration_status='suspended'`;
  gateway becomes unselectable for new connects. Existing tunnels are **not**
  magically terminated by the control plane — the agent must remove peers or
  the tunnel ends naturally; UI/docs must say so honestly.
- **Revoke/deregister (owner for own, admin for any):** terminal. Revoke all
  active credentials, set `revoked_at`, queue `REVOKE_PEER` for every
  non-terminal assignment on that gateway (same durable mechanism as device
  revocation), and end open `gateway_assignments` rows for it. Enrolment
  tokens are revoked.
- **Re-register after revoke:** requires a fresh enrolment (new token, new
  credential). A revoked gateway ID must not silently return to service.
- **Account deletion / owner suspension:** private gateways whose owner user
  is suspended/deleted become unselectable (selection joins `vpn_users.status='active'`);
  operator cleanup follows the runbook. FK is `RESTRICT` so deletion cannot
  orphan quietly.

---

## 7. Immediate hardening required before any private-gateway UI

These are preconditions, not Phase 4 polish:

1. **Fix `/servers/assign`:** validate that entry/exit servers exist, are
   eligible, and are visible/owned by the caller — or restrict the endpoint to
   operator/admin. Today any authenticated user can create assignment rows
   pointing at arbitrary servers. (The row is not consumed by connect today;
   that makes it latent, not safe.)
2. **Fix `/servers/recommended`:** it currently recommends without the
   agent-eligibility filter used by connect. Either apply the same predicate
   or mark the endpoint operator-facing. Recommendations must never be
   inventory the connect path would reject.
3. **Ownership predicate in one place:** selection, inventory, GeoShift, and
   explicit connect must share a single `isGatewaySelectableForUser` check —
   no per-endpoint re-implementations.
4. **404-not-403 for other users' private gateways**, including existence
   leakage via error messages, timing-safe enrolment errors, and no private
   gateways in global counts exposed to ordinary users.
5. **Audit coverage:** enrolment create/consume/expire, credential
   issue/rotate/revoke (existing), suspend/revoke/deregister, selection
   denials for private gateways. Never log secrets, signatures, tokens, or
   peer private material (there is none).

---

## 8. Proposed API surface (design only)

```text
POST   /api/v1/gateways/private                          auth        create pending + enrolment secret (once)
GET    /api/v1/gateways/private                          auth        own gateways only
GET    /api/v1/gateways/private/:id                      owner/op/admin; others → 404
PATCH  /api/v1/gateways/private/:id                      owner       display_name, claimed location (WG key/pool changes force re-verification)
POST   /api/v1/gateways/private/:id/enrolment/rotate     owner       revoke pending token, mint new one
POST   /api/v1/gateways/private/:id/suspend              owner/op/admin
DELETE /api/v1/gateways/private/:id                      owner/admin revoke (terminal)
POST   /api/v1/gateways/private/:id/credentials          owner(admin-managed gateway: admin only, existing route)
POST   /api/v1/gateways/private/:id/credentials/:cid/revoke  owner/admin

POST   /api/v1/gateway-agent/v1/enrol                    enrolment-secret + agent signature (contract addendum)

GET    /api/v1/servers?ownership=managed|private|auto    auth        auto = managed + caller's own verified private
GET    /api/v1/servers/recommended?ownership=...         auth        same eligibility as connect
POST   /api/v1/connections/connect  {gatewayId?, ownership?}         explicit, validated, fail-closed
```

Response labels must make ownership explicit, e.g.
`{ownership:'managed', label:'Kenya Konnect — Germany'}` vs
`{ownership:'private', label:'My Private Gateway — Nairobi (owner-supplied location)'}`.
Only gateways that are deployed, verified, and currently healthy may be
offered for connection.

---

## 9. Open decisions for approval (Phase 2 gate)

1. Operator approval required for first private-gateway eligibility, or
   purely technical verification? (Recommendation: technical verification +
   operator-visible queue; approval flag available per gateway.)
2. Enrolment-key generation: agent-generated Ed25519 keypair stored beside the
   agent env (0600), vs operator-supplied. (Recommendation: agent-generated;
   public key only ever leaves the host.)
3. Claimed location for private gateways: free-text country/city vs existing
   `vpn_server_locations` rows. (Recommendation: reuse location rows, label as
   owner-supplied.)
4. Dynamic endpoint updates: agent-reported endpoint (contract addendum) vs
   require static IP/hostname at registration. (Recommendation: require a
   reachable hostname/IP at enrolment; signed endpoint updates in Phase 4.5.)
5. Multi-device use of one private gateway: allowed from day one (owner's own
   devices), subject to pool capacity — recommended yes.
