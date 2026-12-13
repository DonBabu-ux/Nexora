# KENYA KONNECT — PRODUCT REBRANDING REPORT

> **Decision date:** 2026-12-13  
> **Official product name:** Kenya Konnect  
> **Core networking feature:** RouteShift  
> **Status:** Phase 1 display-name rebrand partially implemented; technical
> identifiers intentionally frozen pending the staged migration plan in §7.  
> **Authority:** `KENYA_KONNECT_PRODUCT_BRIEF.md` (product identity),
> `PROJECT_BRIEF.md` (engineering/security rules, preserved verbatim).

---

## 1. Executive summary

The repository has been inspected before modification. User-visible product
names in the Android app, welcome/auth flow, current README/legal/deployment
documentation headings and prose, and the served legal-page title now use
**Kenya Konnect**. Historical milestone records and the authoritative
`PROJECT_BRIEF.md` were not rewritten.

No Android package, Kotlin package, database, API-route, environment-variable,
cryptographic-context, gateway-agent-wire-contract, credential, device-record,
or stored-session identifier was renamed in this phase. Those identifiers are
load-bearing: changing them in place would invalidate installs, sessions,
device registrations, gateway credentials, or agent communication. They are
catalogued below with a separate, staged migration plan (§7).

**RouteShift verdict:** the existing M2/M3 architecture can support the
managed-first hybrid model without replacing the tunnel, database, provisioning
queue, or gateway agent. Managed single-hop routing has real control-plane and
device-registration machinery, but has **not** yet been physically validated
end-to-end (see `M3_8_GATEWAY_VALIDATION_REPORT.md`). Private-gateway support
requires new ownership, enrolment/proof-of-control, authorization, and
endpoint-health components; ISP exits and multi-hop require new data-plane
work; intelligent scoring requires measured inputs that are only partly
collected today.

---

## 2. Inventory method and snapshot

Occurrences of `nexora` (case-insensitive) were counted across text files,
excluding `node_modules/`, build output, `.git/`, and binary assets. The local
`.env` file was counted by filename only; none of its values are reproduced
here. After the display-name edits in this phase, the snapshot is **74 files /
603 occurrences**. Occurrence counts are an inventory aid, not a migration
checklist: one identifier in a protocol header matters more than dozens of
references in a historical report.

The largest remaining concentrations are:

| Area | Examples | Treatment |
|---|---|---|
| Authoritative/historical records | `PROJECT_BRIEF.md`, `M0_REPORT.md`, `M2_STATUS.md`–`M8_STATUS.md`, `M3_7`/`M3_8` reports, `BLUEPRINT.md`, `FINAL_COMPLETION_REPORT.md` | Preserve verbatim; interpret through the product brief. Optional rename banners only. |
| Android implementation | `frontend/android/app/build.gradle`, Kotlin sources under `com.nexora.*`, manifest, `settings.gradle` | Frozen technical identifiers (§5). |
| Gateway operations | `infra/scripts/install-gateway.sh`, `docs/KE_GATEWAY_RUNBOOK.md`, systemd/logrotate examples | Frozen host identifiers (§5); prose brand references updated where safe. |
| CI/release | `.github/workflows/build-release-apk.yml`, artifact/asset names, Gradle signing properties | Frozen for this phase; rename only via §7 dual-publish plan. |
| Backend/agent packages | `package.json` names/descriptions, service ids in health/monitoring responses | Mostly technical/API-visible identifiers; descriptions can be updated separately. |
| Local/deployment config | `.env`, `.env.example`, `docker-compose.yml` defaults/volumes | Values and volume names are deployment state; do not rename casually. |

---

## 3. User-facing branding changed in Phase 1

| Surface | Current state |
|---|---|
| Android launcher label | `frontend/android/app/src/main/res/values/strings.xml`: `app_name = Kenya Konnect` |
| React Native display name | `frontend/app.json`: `displayName = Kenya Konnect` (technical root `name = NexoraMobile` unchanged) |
| Welcome/auth | New Kenya Konnect welcome, login, and registration experience (`KENYA_KONNECT_AUTH_WELCOME_REPORT.md`) |
| Home header | “KENYA KONNECT” |
| Legal HTML title | “Kenya Konnect” (`backend/src/routes/legal.routes.js`) |
| Legal documents | `docs/legal/PRIVACY_POLICY.md`, `TERMS_OF_SERVICE.md`, `REFUND_POLICY.md`: product name updated. **This was a name-only pass; the documents still need substantive legal review before publication.** |
| Current project docs | Titles/intro prose in `README.md`, `frontend/README.md`, `gateway-agent/README.md`, `docs/DEPLOY.md`, `docs/DEPLOY_MYSQL.md`, `docs/PRODUCTION_HARDENING.md`, and `docs/GATEWAY_AGENT_CONTRACT.md` updated where the word was prose rather than a command, path, env var, or artifact name. |

### User-facing occurrences deliberately not renamed yet

- Release/workflow display strings and downloadable names: workflow title
  “Build & Release NEXORA APK”, artifacts `NEXORA-debug-apk` /
  `NEXORA-release-apk`, release asset `NEXORA.apk`. Renaming these changes
  published URLs and user instructions; §7 requires a dual-publish transition.
- `BLUEPRINT.md` and older M8 deployment notes still use the former name.
  They should be superseded or bannered in a docs pass rather than mechanically
  rewritten, because several statements are already historical.
- Historical reports keep NEXORA as the name under which the work was recorded.
- Legal documents still contain pre-rebrand operational placeholders (for
  example, a generic support channel). Kenya Konnect naming does not by itself
  make them publication-ready.

---

## 4. Technical identifiers preserved (do not blindly replace)

### 4.1 Android identity and native bridge

| Identifier | Location / role | Why frozen |
|---|---|---|
| `com.nexora.app` | Gradle namespace/applicationId, manifest package context, install identity | Changing it creates a different Android app/install; it does not update the existing app in place. |
| `com.nexora.app.*`, `com.nexora.vpn.*` | Kotlin packages: `MainActivity`, `MainApplication`, `NexoraApplication`, `VpnModule`, `VpnPackage`, setup/Wi-Fi/service classes | Source rename is possible in isolation, but must be coordinated with manifest class names, reflection/service wiring, tests, and release validation. No user benefit justifies doing it silently. |
| `NexoraMobile` | `app.json:name`, `MainActivity.getMainComponentName()`, Gradle `rootProject.name` | React Native component registration identity. Changing one side breaks app startup. |
| `NexoraVpn` | Native module name expected by `frontend/src/lib/vpn.ts` | JS/native bridge contract. |
| `NexoraVpnService`, `NexoraVpnServiceHelper`, `NexoraApplication` | Kotlin class names and manifest service name | Android component identity and existing installs. |
| `nexora_tunnel`, `nexora_secure_secrets` | SharedPreferences file names | Existing on-device state; renaming without migration loses persisted tunnel/secret pointers. |
| `nexora_secret_store_v1`, `nexora_tunnel_config_key_v1` | AndroidKeyStore aliases | Existing encrypted secrets are bound to these keys. A rename requires decrypt/re-encrypt migration or new-key generation semantics. |
| `nexora_vpn_channel` | Notification channel id | Existing devices retain channel state under the old id; renaming resets notification preferences. |

### 4.2 Device identity and local storage

| Identifier | Role | Migration constraint |
|---|---|---|
| `nexora.device.register.v1:<userId>:<nonce>` | Ed25519 proof-of-possession message in `backend/src/services/devices.service.js` and `frontend/src/features/devices/encoding.ts` | Cryptographic context. Changing it invalidates signatures made under the old context and must be versioned (`v2`) with dual verification during transition. |
| `nexora_access`, `nexora_refresh`, `nexora_user` | AsyncStorage auth keys in `frontend/src/lib/storage.ts` | Existing sessions disappear if keys are renamed without read-fallback migration. |
| `nexora_wg_private`, `nexora_wg_public`, `nexora_pop_secret`, `nexora_pop_public`, `nexora_device_id` | Device identity storage keys in `deviceRegistration.ts` | Private-key pointers and registered device binding. Renaming without migration can orphan identities and force re-registration. |
| `device_public_keys`, `vpn_devices`, `user_sessions` | Generic (non-brand) table names | No rename needed for product branding; record identity is by ULID, not by brand string. |

### 4.3 Gateway-agent wire contract and credentials

| Identifier | Role | Migration constraint |
|---|---|---|
| `x-nexora-gateway-id`, `x-nexora-timestamp`, `x-nexora-nonce`, `x-nexora-signature`, `x-nexora-contract-version` | Agent request headers in backend middleware and agent client | Deployed agents and control plane must be upgraded compatibly. Header rename without dual acceptance breaks every gateway. |
| Contract version `1` | `gateway_operations.contract_version`, agent registration/pull envelopes | Introduce `2` only with dual-accept window and fleet inventory. |
| `gateway_agent_credentials.secret_hash` | Stores `sha256(secret)`; that hash is also the HMAC key derivation input | Credential material at rest. Renaming the column is unnecessary; rotating secrets is the real control. Existing gateway records/credentials remain valid. |
| `GATEWAY_ID`, `GATEWAY_SECRET` | Agent environment variables | Generic names already; keep. |
| `NEXORA_AGENT_ENV_FILE` | Optional agent env-file override | Rename only with fallback to the old name so existing units keep working. |

### 4.4 Backend, database, and deployment names

| Identifier | Role | Constraint |
|---|---|---|
| `nexora-control-plane` | npm package name; `service` field in health/monitoring JSON; current Render hostname component | API-visible and deployment-visible. Changing the JSON field is an API change; changing the host is a DNS/deployment migration. |
| `nexora` database/user defaults | `backend/src/config/env.js`, `.env.example`, Docker MySQL defaults | Existing deployments have real MySQL users/databases/volumes with these names. New deployments may choose Kenya Konnect names; existing ones must not be renamed by a code-only change. |
| `nexora_mysql`, `nexora_redis` | Docker Compose volume names | Renaming orphans data volumes unless explicitly migrated. |
| `NEXORA_PUBLIC_BASE_URL` | Payment/public base URL env var | Rename only with old-name fallback. |
| `product: 'NEXORA'` | Paystack initialization metadata in `payments.service.js` | Historical payment records/webhooks may carry it; change only for new payments after reconciliation design. |
| Migration filenames `0001`–`0009` and `schema_migrations.name` | Applied-migration ledger | Never rename applied migrations. New work is additive (`0010_*` onward). |

### 4.5 Host/OS and CI identifiers

| Identifier | Role | Constraint |
|---|---|---|
| `nexora-agent` system user, `nexora-gateway-agent` unit, `/opt/nexora`, `/etc/sudoers.d/nexora-agent-wg` | Gateway host install layout | Existing hosts, sudoers rules, and systemd units reference these. Migrate per host with a tested rollback. |
| `inet nexora` nft table, `nexora.nft`, `99-nexora.conf`, `nexora.conf` | Firewall/sysctl/Unbound/journald filenames | Renaming can duplicate firewall tables or lose rules on existing hosts. |
| `NEXORA_RELEASE_*` Gradle properties and GitHub secret mapping | Release signing configuration | CI secrets and developer machines are configured around these names. Add new names as preferred aliases; keep old names working. |
| `nexora-test-release.keystore` (alias `nexora`) | Bundled test-only signing fallback | Public/test credential material; must be rotated/replaced before real distribution regardless of branding. |
| `NEXORA.apk`, `NEXORA-debug-apk`, `NEXORA-release-apk` | Published artifacts | URLs/bookmarks/scripts may reference them. Dual-publish before switching. |
| Repository path `DonBabu-ux/Nexora` in docs/URLs | GitHub location | A GitHub repo rename redirects web URLs, but clones, CI badges, release links, and permissions still need an explicit transition. Out of scope for this code phase. |

---

## 5. Existing components: support, modify, or newly required

### 5.1 Can support RouteShift with little or no change

| Component | Evidence in repo | RouteShift use |
|---|---|---|
| User/device identity (M2) | User-bound single-use nonces, Ed25519 PoP, active-key ownership, device revocation and tombstoning in `devices.service.js` | Private gateways must attach to the same authenticated user/device model; no parallel identity system. |
| Session/device binding | `requireAuth` checks live session and bound-device status; login can bind `deviceId` | Revoking a device still invalidates bound sessions and blocks connects. |
| Gateway registry (managed) | `vpn_servers` + `vpn_server_locations` + `servers.service.js` | Managed catalogue, capacity, status, WireGuard endpoint metadata. Needs ownership discriminator for private rows. |
| Durable provisioning (M3) | `gatewayProvisioning.service.js`, `gateway_operations`, `gateway_peer_assignments`, ack/sync/reconciliation | Reuse unchanged for private gateways: queue → agent applies → ack → only then config. |
| Agent transport | HMAC-SHA256 over method/path/timestamp/nonce/body hash, DB nonce replay store, credential-derived identity | Reuse for any gateway row once authorized. No inbound SSH/RPC shortcut. |
| GeoShift | `geoshift.service.js`: revoke old peer (confirmed) → provision in target country → config only after ACTIVE | Becomes a RouteShift “switch location” operation. |
| Connection sessions | `connections.service.js`: verifies owned active device + exact registered public key; agent-mode fail-closed errors | Selection must be inserted before allocation without weakening these checks. |
| Android tunnel | Native `VpnService` + WireGuard; handshake-gated CONNECTED reporting (U-1) | RouteShift changes which peer config is requested, not the tunnel engine. |

### 5.2 Components that must be modified

| Component | Required change | Why |
|---|---|---|
| `servers.service.js` selection/list | Agent-eligibility filters are used by connect, but `GET /servers/recommended` calls `getRecommendedServer` without `agentEligible`; `listGateways` reports `agentOnline` but does not hide stale gateways. Add ownership-aware eligibility and scoring. | A recommendation must never point at a gateway that cannot confirm provisioning. |
| `POST /servers/assign` | Currently any authenticated user can insert a `gateway_assignments` row for arbitrary entry/exit server IDs after only a device-ownership check. Validate server existence/eligibility/ownership or restrict to operator/admin. | Without this, a future private-gateway feature would leak cross-user assignment capability. The agent connect path does not consume `gateway_assignments` today. |
| Gateway inventory API + `NetworkScreen` | Return/consume ownership, display name, verified/eligible state; label managed vs private; only show deployed+verified gateways. | Ownership must be unambiguous in UI and API. |
| Connection request/service | Accept an explicit gateway/ownership preference; authorize it; preserve device/key checks and provisioning-ack gating. | RouteShift selection happens here, not only in GeoShift country rotation. |
| GeoShift service | Generalize from country-only to ownership-aware route switching; decide make-before-break vs current revoke-first semantics and record the choice. | Current flow guarantees no config before ACTIVE, but there is a tunnel gap while the old peer is revoked first. |
| Agent registration/status schemas | Strict Zod schemas reject unknown fields. Any new reported fields (endpoint, exit set, gateway public key) need a contract-version plan. | Private/dynamic gateways cannot be represented honestly with only CPU/memory metrics. |
| Health ingestion | Agent heartbeat currently reports interface/peer count/CPU/memory; `latencyMs` is accepted by schema/DB but not collected by the agent. | Intelligent routing needs measured, stored inputs — not invented values. |
| Docs/runbooks | Brand prose updated in this phase; operational identifiers remain old until per-host migration. | Operators need to know which names are display-only. |

### 5.3 New components required (not present today)

1. **Gateway ownership model** — `ownership_type`, `owner_user_id`, visibility, registration/verification state on `vpn_servers`, plus constraints/indexes (design in `ROUTESHIFT_GATEWAY_OWNERSHIP.md`).
2. **Private-gateway enrolment & proof of control** — one-time hashed enrolment secret, agent key/WireGuard-public-key confirmation, health/sync verification, approval/suspension lifecycle.
3. **Authorization layer for gateway visibility/selection** — owner-only private visibility, operator/admin oversight, hardened assign endpoint.
4. **Dynamic endpoint handling** — private gateways may sit behind NAT or have changing addresses; stored `public_ip` alone is insufficient.
5. **ISP-exit model and data-plane routing** — `gateway_exits`, per-exit NAT/policy routing on the gateway, agent reporting, selection by exit.
6. **Multi-hop link protocol** — entry/exit roles, gateway-to-gateway authenticated WireGuard links, per-hop keys generated on gateways, loop/DNS/leak protections.
7. **Measurement & scoring engine** — timestamped latency/loss/stability/capacity samples with confidence, explainable `scoreBreakdown`, failover policy. ANI today is partial: health rows exist, scoring is capacity + `RAND()` tie-break.
8. **RouteShift management UI** — ownership-labelled catalogue, private-gateway registration/status/revoke flows, connection explanations. Guest mode must remain excluded from these authenticated flows.

---

## 6. Can the M3 architecture support managed-first hybrid?

**Yes, with additions — not by relabelling.** M3 already separates control plane
from data plane, keeps private keys off the control plane, queues durable
operations, waits for agent acknowledgement before issuing config, reconciles
actual vs desired peers, and fails closed with descriptive errors. Those are
exactly the properties a managed-first hybrid needs.

The gaps are equally specific:

- No ownership/authorization dimension on gateways.
- No self-service enrolment or proof-of-control flow; credentials are
  admin-issued only (`POST /admin/gateways/:serverId/credentials`, admin role).
- Recommendation/inventory endpoints are not fully eligibility-filtered.
- `gateway_assignments` (entry/exit) exists but is **not** integrated into the
  agent provisioning path; multi-hop is schema shape only.
- Health metrics are insufficient for intelligent routing (no agent-collected
  latency/loss/stability; capacity is a static operator score).
- **Physical validation is still outstanding.** M3.8 is NO-GO for operations
  until B-1 (a real VPS gateway), B-2 (physical Android), and B-3 (deployed
  control-plane URL) clear. RouteShift design must not be used to skip the
  single-hop tunnel proof.

No second database, tunnel protocol, agent implementation, or traffic path
through the Node API is required or proposed.

---

## 7. Separate technical-identifier migration plan (not executed)

Approval rule: each numbered stage below needs its own explicit approval,
backup/rollback plan, and verification gate. Do not combine stages.

### Stage A — Display and documentation (mostly done)

- Product display strings, legal titles, README headings/prose: Kenya Konnect.
- Keep historical records verbatim; optionally add a one-line banner:
  “Recorded under the former product name NEXORA; see `KENYA_KONNECT_PRODUCT_BRIEF.md`.”
- Publish the release under a new asset name only with dual publishing (§Stage B).

### Stage B — Additive aliases (backwards-compatible renames)

- Environment variables: accept `KENYA_KONNECT_PUBLIC_BASE_URL`
  (preferred) **and** `NEXORA_PUBLIC_BASE_URL` (fallback) indefinitely;
  same pattern for `KENYA_KONNECT_AGENT_ENV_FILE` and `KENYA_KONNECT_RELEASE_*`
  Gradle properties.
- Health/monitoring JSON: add `product: "Kenya Konnect"` alongside the legacy
  `service: "nexora-control-plane"`; deprecate the latter only after consumers
  are known.
- Release pipeline: publish both `NEXORA.apk` and the new asset name for at
  least one release cycle; update README links last.
- Package descriptions (`nexora-control-plane`, etc.) may be reworded without
  renaming npm package `name` fields.

### Stage C — App-local storage migration (user-data release)

- Introduce new AsyncStorage/AndroidKeyStore namespace with **read fallback**
  to `nexora_*` keys, one-way migration on first successful read, and rollback
  retention until the migration is proven across releases.
- Never migrate by deleting old keys first. Test: upgrade with existing
  session + device identity → still signed in → still same device → revoke path
  still works.
- Notification channel id: create the new channel alongside the old; abandon
  the old only after a release boundary.

### Stage D — Database/deployment names (new deployments first)

- Table names are already generic (`vpn_*`); do **not** rename them.
- New deployments may default to a `kenya_konnect` database/user. Existing
  deployments keep `nexora` DB/user/volumes unless a planned
  dump/migrate/restore window is approved. Code must keep reading
  `DB_NAME`/`DB_USER` env vars in both cases.
- Payment metadata `product`: switch only for newly initialized payments and
  only after webhook/reconciliation confirms nothing reads the old value
  operationally. Historical rows stay untouched.

### Stage E — Cryptographic context and agent contract v2

- Device PoP: introduce `kenya_konnect.device.register.v1:` (or `v2` suffix)
  only with dual verification keyed by message version; old signatures remain
  verifiable during the window. Never silently change the context string.
- Agent headers: `x-kenya-konnect-*` accepted **in addition to** `x-nexora-*`
  for a defined transition; canonical signing string must bind the contract
  version so downgrade/replay across versions is impossible. Upgrade agents
  fleet-wide, inventory stragglers via `last_agent_seen_at`, then retire v1.
- Existing credentials and gateway IDs remain valid throughout; rotation is by
  issuing new credentials, not by renaming rows.

### Stage F — Android package identity (separate product decision)

Changing `applicationId` is **not** an in-place rename: Android treats it as a
different app. Options, in order of preference:

1. **Keep `com.nexora.app` permanently** as an invisible technical identifier
   (recommended). Users see “Kenya Konnect”; nothing breaks.
2. If a new package is ever mandated, treat it as a new-app launch: new
   listing, signed migration/export-import of account/device identity,
   re-registration of WireGuard keys, user communication, and a support path
   for stragglers. Budget it as a release programme, not a refactor.

Kotlin package/class renames (`com.nexora.*` → new namespace) are source-only
and may be done independently **only** with manifest/service/native-module
changes in the same tested release; they still do not change `applicationId`.

### Stage G — Host/OS and repository names (per-environment)

- Gateways: introduce new user/unit/paths/table names alongside the old on one
  test host, prove rollback, then migrate host-by-host. Never rename the nft
  table or sudoers rule in the same change that restarts provisioning.
- Docker volumes: new names only for fresh deployments; existing volumes are
  migrated by backup/restore, not by editing Compose and hoping.
- GitHub repo rename: schedule explicitly (redirects, clone URLs, CI secrets,
  release links, docs). Until then, keep links as-is.

---

## 8. Compatibility risks if this is done badly

| Risk | Consequence | Guardrail |
|---|---|---|
| Rename `applicationId` casually | Users get a second app; sessions/keys stranded | Stage F decision gate |
| Rename storage keys/aliases without fallback | Forced logout, orphaned device identity, revoked-key tombstone collisions | Stage C dual-read migration |
| Change PoP context string | New registrations fail signature verification | Versioned dual-verify (Stage E) |
| Rename agent headers without dual accept | All gateways silently drop offline | Contract v2 window + fleet inventory |
| Rename DB/user/volumes on live deployment | Control plane boots against empty/missing data | Env-driven names; Stage D maintenance window |
| Rename applied migrations | `schema_migrations` mismatch; re-application errors | Additive migrations only |
| Rename release asset without dual publish | Existing download links/scripts break | Dual-publish one cycle |
| Legal name-only edit mistaken for legal review | Unreviewed policies presented as final | Flagged in §3; legal review required |

---

## 9. Phase 1 completion criteria and current status

- [x] Repository inspected and occurrences classified (this report).
- [x] App display name, welcome/auth, Home header, and served legal title use Kenya Konnect.
- [x] Current README/legal/deployment prose titles updated; commands, paths, env vars, and artifact names preserved.
- [x] Historical/authoritative records preserved verbatim.
- [x] No package, database, protocol, credential, or host identifier renamed.
- [ ] Legal documents substantively reviewed for the Kenya Konnect entity/support channel (name-only pass done; review outstanding).
- [ ] Release asset/workflow display names dual-published under the new brand (Stage B, §7).
- [ ] Optional rename banners on historical milestone reports.
- [ ] Android screenshot against the reference design captured on a device (blocked in this environment; see `KENYA_KONNECT_AUTH_WELCOME_REPORT.md` §7).

**Stop gate honoured:** no database, Android-package, cryptographic-protocol,
or infrastructure change was made in this phase. The next approvals needed are
(a) legal review, (b) the Stage B alias/dual-publish changes, and (c) the
RouteShift Phase 2 schema/API decisions in `ROUTESHIFT_IMPLEMENTATION_ROADMAP.md`.
