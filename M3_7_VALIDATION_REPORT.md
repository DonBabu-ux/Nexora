# NEXORA M3.7 — Pre-Gateway Validation & Deployment Readiness Report

**Date:** 2026-12-10
**Scope:** database compatibility (real MySQL), gateway-agent security audit,
real WireGuard driver review, Android integration review, deployment
readiness. No VPS provisioned, no production gateway touched, no paid services.

## TL;DR — recommendation

**Conditional GO for one Kenya gateway, test users only.**
**NO-GO for production user traffic until physical-Android validation passes.**

The control plane + agent contract now survives real-MySQL execution,
concurrency, revocation, rotation, and adversarial agent requests. Validation
found and fixed **7 confirmed bugs** (DB-1…DB-4, SEC-1, SEC-2, AND-1 below)
that mocked tests could not catch. Remaining blockers are only provable on
real infrastructure: a live `wg0` and a physical Android device — which is
exactly what the first KE gateway deployment is for (checklist:
`docs/KE_FIRST_GATEWAY_CHECKLIST.md`).

### Validation environment (actual)

| Item | Value |
|---|---|
| Host | Ubuntu 24.04.5 LTS arm64 (phone proot), 8 cores, ~14 GB free disk |
| Database | **MySQL 8.0.46-0ubuntu0.24.04.6** (`mysqld`, own datadir in `/tmp/opencode/mysql-data`, 127.0.0.1:3307) — the same engine family/version line the backend targets |
| WireGuard binary | Absent on dev host — **no real `wg` mutations were executed** |
| Databases used | `nexora_clean` (from-scratch), `nexora_m2db` (upgrade), `nexora_e2e` (live HTTP E2E) |

---

## 1. Database validation (real MySQL 8.0.46)

### 1.1 Clean install — all migrations from the beginning

```bash
DB_HOST=127.0.0.1 DB_PORT=3307 DB_USER=nexora DB_PASSWORD=… DB_NAME=nexora_clean \
  npm --prefix backend run migrate
# apply 0001_init.sql … 0008_gateway_agent.sql — done (exit 0)
# re-run: all skipped (idempotent)
```

Schema verified incl. generated unique slots on
`gateway_peer_assignments` (`active_address_slot`, `active_key_slot` —
non-terminal states only).

### 1.2 Upgrade from an M2-era database

Applied 0001–0007 to `nexora_m2db`, inserted fixture M2 data (user, device,
public key, session), then restored 0008 and re-ran migrate: **applied 0008
only, all M2 rows preserved** (users/devices/keys/sessions counts verified),
`pop_public_key` column present.

### 1.3 Rollback / recovery

MySQL DDL auto-commits; there are no down-migrations (documented). Forward
recovery verified: dropped `gateway_sync_runs` + deleted the 0008
`schema_migrations` row on `nexora_clean`, re-ran migrate → table recreated,
duplicate-column notices tolerated, exit 0. Recovery procedure for operators:
fix the failing statement, re-run `npm run migrate`.

### 1.4 Concurrency & lifecycle (real DB, backend services directly)

Scripted against `nexora_e2e` (`createProvisionRequest`, `pullNextOperation`,
`handleOperationAck`, `queueRevocationsForDevice`, `waitForAssignmentActive`):

| # | Scenario | Result |
|---|---|---|
| 1 | Two devices allocate concurrently | Distinct tunnel IPs (`.2`/`.3`) |
| 2 | Same device concurrent connect ×2 | Exactly 1 non-terminal assignment (retry returns winner) |
| 3 | Same WG public key, different device, same gateway | Rejected (`ER_DUP_ENTRY` after retries), no orphan row |
| 4 | Same key on a *different* gateway | Allowed (slots are per-server, as designed) |
| 5 | Raw SQL duplicate active address | Rejected `ER_DUP_ENTRY` by generated unique slot |
| 6 | Provision ack `FAILED` | Assignment `FAILED`, slot released for re-provision |
| 7 | Provision timeout (60 ms wait) | Assignment preserved `PENDING` (not failed); late ack → `ACTIVE` |
| 8 | Revoke → pull → ack | `REVOKING → REVOKED`; slot reusable immediately |

### 1.5 Bugs found by real MySQL (mocked pools hid all of these)

| ID | Bug | Fix |
|---|---|---|
| DB-1 | Migrations used MariaDB-only `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` — syntax errors on MySQL 8 (0002/0003/0004/0007/0008) | Portable MySQL syntax; multi-column ALTERs split into per-column statements so partial re-runs tolerate per-column duplicates via the runner |
| DB-2 | `vpn_usage` FK referenced `vpn_apps`, a table never created — 0003 could never apply | Minimal `vpn_apps` table added to 0003 before `vpn_usage` |
| DB-3 | `insertAssignmentWithProvision` inserted the operation row **before** its assignment → FK `ER_NO_REFERENCED_ROW_2` on every first provisioning against a real DB | Insert assignment first (FK), then operation, then link `operation_id` |
| DB-4 | Concurrent allocations deadlocked (`SELECT … FOR UPDATE` gap locks over the address scan) | Optimistic address scan (unique slots are the guard) + bounded retry on `ER_DUP_ENTRY`/`ER_LOCK_DEADLOCK`/`ER_LOCK_WAIT_TIMEOUT` with backoff in `createProvisionRequest` |

Related deployment finding: MySQL 8.4 removed `mysql_native_password`;
`docker-compose.yml` pinned to `mysql:8.0` (validated line) with the
auth-plugin/TLS requirement documented in `docs/DEPLOY_MYSQL.md`.

---

## 2. Security audit — gateway agent & provisioning lifecycle

Live-tested against real MySQL + real HTTP + a real agent subprocess
(`MOCK_WG=true`), plus code review. Verdicts:

| # | Check | Verdict | Evidence |
|---|---|---|---|
| S-1 | HMAC canonicalization matches agent↔backend | ✅ | Fixed test vector in both suites; live interop test (agent client request verified by backend util) |
| S-2 | Timestamp window (±300 s) | ✅ | Unit boundaries; live stale-timestamp replay rejected earlier in M3 round-trip |
| S-3 | Nonce replay impossible | ✅ | Live: identical signed request twice → 2nd is `401 REPLAY_DETECTED` (DB unique insert) |
| S-4 | Credentials never returned after issuance | ✅ | Live: credential list response contains neither secret nor its SHA-256 hash; only creation response carries the secret (once) |
| S-5 | Rotation invalidates old secret | ✅ | Live: create new → revoke old → old secret `401`, new secret works |
| S-6 | Agent cannot access another gateway's operations | ✅ | Live: GW1 pull returns `null` for GW2's queued op; GW1 ack of GW2 op → `403 OPERATION_NOT_OWNED` |
| S-7 | Body injection (arbitrary WG commands) | ✅ | Live: ack with injected `command` field → strict-zod `400`; agent rejects any payload key outside `{publicKey,tunnelAddress,wgInterface}` (incl. `privateKey`/`presharedKey`) |
| S-8 | Only approved interfaces; AllowedIPs restricted | ✅ | Payload interface must equal agent-configured interface (both sides); tunnel address must be single `/32` inside the gateway pool, never network/broadcast/gateway — unit + live DB checks |
| S-9 | Private-key material never accepted | ✅ | Backend validator rejects private-key fields; provisioning payload schema is strict; connect response checked to not contain client private key (live assert) |
| S-10 | No secrets in logs | ✅ | Code grep: no secret/signature logging in agent or gateway backend paths; live agent stdout asserted secret-free |
| S-11 | Gateway-agent process permissions | ⚠️ documented | Agent is least-privilege by design (outbound-only, fixed argv `wg set`); deployment checklist now specifies env-file `0600`, scoped sudoers, systemd hardening. Not testable without a real host |
| S-12 | Non-admin cannot mint credentials | ✅ | Live: non-admin create-credential → `403` (admin role required) |

### Security bugs found & fixed during audit

| ID | Finding | Fix / status |
|---|---|---|
| SEC-1 | Gateway selection could randomly pick a gateway with **no online agent** and fail the connect despite a healthy alternative (found live in E2E) | `getRecommendedServer(…, {agentEligible:true})` filters to fresh-heartbeat + WG-key + active-credential gateways in agent mode |
| SEC-2 | **Revoked-key resurrection**: after device revocation + fresh login, the same WG public key could re-register as a brand-new device | Tombstone check in `registerDevice` → `409 DEVICE_KEY_REVOKED`; recovery is local identity reset (new keypair). Live-verified |
| A-7 |*(accepted, documented)* Login sessions are not device-bound (app login sends no `deviceId`), so revoking a device does not invalidate the account token | VPN boundary unaffected: connect → `403 DEVICE_NOT_ACTIVE`, re-registration → tombstone. Recommend binding `deviceId` at login after registration (Android follow-up U-5) |
| A-4 |*(accepted, documented)* Stored credential hash is the HMAC key — DB read access ⇒ forgeable agent requests | DB is already fully trusted in this architecture; mitigated by rotation/revocation. Revisit if DB access model changes |
| A-5 | Global API rate limit is per-IP (120/min): one agent polling at 2 s ≈ 30/min is fine; several gateways behind one egress IP could collide | Deployment note: gateways normally have distinct IPs; raise limit or exempt agent paths if co-located behind NAT |

---

## 3. Real WireGuard driver review (`SystemWireGuard`)

No live mutations executed (`wg` absent on dev host — by design). Review +
fake-runner unit tests:

| Check | Verdict |
|---|---|
| Safe argv, no shell | ✅ `execFile('wg', […])` fixed arrays; injection strings would be inert argv even if they reached it |
| Interface validated | ✅ Regex at agent config load, `SystemWireGuard` constructor, and per-operation payload equality |
| Public keys validated | ✅ Base64-44 regex at PeerService **and** re-checked in the driver (M3.7 defense-in-depth) |
| AllowedIPs restricted | ✅ Single `/32` enforced in PeerService and driver (`assertPeerArgs`) |
| Removal idempotent | ✅ By construction + mock tests; `wg set … remove` exit behaviour on absent peer to be confirmed on first real gateway (checklist §5) |
| Existing peers handled | ✅ Provision overwrites same pubkey's allowed-ips (convergent); sync never auto-deletes unknown peers |
| Restart safety | ✅ Agent is stateless locally (kernel `wg0` is truth); startup sync reconciles; ack loss → server requeue → idempotent re-apply |

Residual driver risks for first-gateway verification: `wg show dump` parsing
assumes the standard tab-separated format; `wg set` permission model
(sudoers scoping) is host-specific. Both are explicit checklist items.

---

## 4. Android integration review

Code-verified (no physical device available — **not** claimed as validated):

| Check | Verdict |
|---|---|
| Registration completes before connect | ✅ `ensureRegisteredDevice()` (nonce + Ed25519 PoP) runs before `/connections/connect`; no placeholder device id fallback exists |
| Registered WG public key is used | ✅ Server enforces `clientPublicKey` == active registered key (`DEVICE_KEY_MISMATCH`); app sends the locally stored identity's public key |
| Correct endpoint/server key in config | ✅ Config template built from the selected gateway's DB row (public IP/port, WG public key, pool DNS `.1`); live E2E asserted both appear and match the provisioned gateway |
| Private key never reaches backend | ✅ Only occurrence is local substitution into the config template on-device; register/connect request bodies contain public material only (grep-verified + live assert) |
| Native tunnel failure reflected in UI | ✅ `connectVpn` catch → `ERROR` state; JS sets `ERROR` + message; CONNECTED only from native status |
| Backend provisioning failure ⇒ no connected state | ✅ `vpn.connect()` is never called when connect API throws (agent-mode gating server-side); UI shows the server error, state `ERROR` |
| Revoked devices cannot reconnect | ✅ Server `403 DEVICE_NOT_ACTIVE` (live-tested); re-registration tombstoned (SEC-2) |

### Bugs fixed in review

| ID | Bug | Fix |
|---|---|---|
| AND-1 | `disconnectVpn()` never tore down the GoBackend tunnel (closed a `ParcelFileDescriptor` the GoBackend path never assigns) — Disconnect would not disconnect on a real device | `backend.setState(tunnel, DOWN, null)` in disconnect and in the connect-error path |
| AND-2 | Dead private-key generation (`initVpn`/`generateWgPrivateKey`) created unused key material unrelated to the registered identity | Removed; service now handles only the config handed to it |

### Unresolved Android issues (must close during/after first-device validation)

- **U-1 Handshake truth:** UI `CONNECTED` follows GoBackend `setState(UP)`
  success, not a verified handshake — a dead peer can look connected.
  Needs tunnel-statistics/handshake-age check before claiming CONNECTED.
- **U-2 Process-death restore:** `START_STICKY` redelivery carries no config;
  after process death the tunnel is not restored (blank-config connect
  attempt is logged only). Persist last config (key material already
  on-device) and re-apply, or accept manual reconnect explicitly in UI.
- **U-3 Network-change handling:** `onNetworkChanged()` is a no-op stub; no
  `ConnectivityManager` callback → Wi-Fi↔cell transitions unhandled (M4).
- **U-4 Revocation while tunnel up:** native `revokeDevice()` exists but
  nothing invokes it; a tunnel on a just-revoked device stays up until
  disconnect/restart. Add foreground/startup device-status check that
  disconnects (server already blocks new connects).
- **U-5 Session binding:** login doesn't send `deviceId`, so sessions stay
  unbound (finding A-7). Bind after registration for tighter revocation.
- **U-6 Private-key storage:** WG private key + PoP secret in AsyncStorage
  (app-private, `allowBackup=false`). Android Keystore wrapping still
  pending — **required before production**, not before a test gateway.
- **U-7 FGS timing:** foreground notification starts after `setState` on a
  worker thread; verify no `ForegroundServiceStartNotAllowed` /
  ANR-window issues on target Android versions during device validation.

---

## 5. Deployment readiness

Updated in this milestone:

- `docs/DEPLOY_MYSQL.md` — MySQL 8.0 pin rationale, auth-plugin/TLS options,
  migration recovery procedure, agent-mode requirement.
- `docker-compose.yml` — `mysql:8.4` → `mysql:8.0` (validated line).
- `gateway-agent/README.md` — env-file permissions, firewall posture
  (outbound-only agent; inbound UDP/51820 for WG), journald rotation,
  restart behaviour.
- `docs/KE_FIRST_GATEWAY_CHECKLIST.md` — step-by-step single-gateway manual
  deployment + verification + go/no-go gate for user traffic.
- Backend/agent `.env.example` — gateway provisioning variables documented.

Still manual/operator-owned (by design, checklist §6): monitoring alerts on
heartbeat staleness, DB backups, credential rotation schedule.

---

## 6. Exact test commands & actual results

```bash
# Unit suites (mocked, no DB)
npm --prefix backend test
#   → 15 pass, 0 fail (4 M2 PoP/device + 11 gateway contract)
npm --prefix gateway-agent test
#   → 9 pass, 0 fail

# Real MySQL 8.0.46 (local instance, port 3307)
DB_HOST=127.0.0.1 DB_PORT=3307 DB_USER=nexora DB_PASSWORD=… DB_NAME=nexora_clean \
  npm --prefix backend run migrate
#   → apply 0001…0008, done (exit 0); re-run all skipped
# Upgrade: 0001–0007 + M2 fixtures → +0008 applied, rows preserved (verified)
# Recovery: drop gateway_sync_runs + delete 0008 record → re-migrate restores it
# Concurrency/lifecycle script (backend services vs real DB)
#   → distinct IPs under concurrency, 1 assignment same-device race,
#     duplicate-key/address rejection, FAILED release, timeout preservation,
#     revoke->REVOKED slot reuse: ALL OK

# Live HTTP E2E (backend + MySQL + agent subprocess, MOCK_WG=true)
curl http://127.0.0.1:3199/health   # → ok
node m37-e2e.mjs
#   → credential secrecy, non-admin 403, agent heartbeat in DB, PoP register,
#     nonce replay 400, connect ACTIVE w/ correct endpoint+server key,
#     cross-gateway pull isolation + foreign ack 403, injected-command ack 400,
#     revoke->REVOKED, reconnect 403, tombstone 409, rotation 401/OK,
#     secret-free logs: ALL OK
```

MySQL instance used for validation (reproducible locally):

```bash
mysqld --initialize-insecure --datadir=/tmp/opencode/mysql-data --user=root
mysqld --datadir=/tmp/opencode/mysql-data --socket=/tmp/opencode/mysql-run/mysql.sock \
  --bind-address=127.0.0.1 --port=3307 --user=root --mysqlx=OFF --skip-name-resolve
```

---

## 7. GO / NO-GO

**GO** — provision **one** KE gateway for test users, following
`docs/KE_FIRST_GATEWAY_CHECKLIST.md`, *provided*:

1. MySQL stays on the validated 8.0 line (or TLS-to-MySQL lands before 8.4).
2. A physical Android test device is available for the §5 verification
   steps, including U-1/U-2 observation (handshake truth, restart restore).
3. Gateway stays test-users-only until those device checks pass; U-6
   (Keystore) remains a pre-production blocker, not a test-gateway blocker.

**NO-GO** for production users / DE / US gateways until: physical-device
tunnel validation passes (incl. disconnect teardown AND-1 fix on-device),
revoked-while-connected behaviour (U-4) is decided or fixed, and credential
rotation + backup/restore are rehearsed once.
