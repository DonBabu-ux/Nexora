# Kenya Konnect — Global Gateway Architecture (Batch 3)

Date: 2026-12-13. Target countries (KE, US, UK, DE, NL, SG, JP, ZA, CA, FR, AU…)
are **expansion targets, not deployed claims**. A location is connectable only
when a real, registered, verified, healthy gateway exists there.

## Inventory model (live schema)

- `vpn_server_locations`: country_code/name, city, region_label, active flag.
  Unique `(country_code, city)`.
- `vpn_servers`: hostname/public IP, WG public key/port, status, capacity
  score, M3 agent columns (interface, pool CIDR, agent version/status,
  last seen), RouteShift columns (ownership/visibility/display name/
  registration status, role entry|exit|both, link identity), `location_id` FK.
- `gateway_exits` (0011): per-gateway upstream ISP exits (label, ISP, country/
  city, public IP, egress interface, status, capacity, last report).
- `gateway_links` (0012): entry↔exit pairs with per-side ack timestamps.

## Discovery/selection (real data only)

`GET /servers` returns only active+visible rows with honest `agentOnline`,
registration status, ownership label, selectability, latest health sample and
active peer count. `GET /servers/recommended` and connect share one
predicate (active, WG key, verified, fresh heartbeat, credential) ranked by
measured scoring (`routingScore.service.js`: capacity, pool headroom, fresh
latency/loss, heartbeat age — deterministic, with `scoreBreakdown`).
There is no hardcoded server list anywhere; empty inventory renders empty.

## Per-country deployment checklist (unchanged gate)

Deploy gateway → WireGuard + forwarding/NAT → DNS (no query logging) →
firewall default-drop → install agent (scoped sudo) → register row +
credential → heartbeat/sync observed → provisioning test → exit-IP proof →
physical Android tunnel test → only then mark location available.
No country is marketed before its gateway passes this list.

## Current actual availability

**Zero deployed gateways.** No VPS has been provisioned (operator action,
runbook `docs/KE_GATEWAY_RUNBOOK.md`). The catalog UI therefore correctly
shows “No active gateways reported by the control plane” until then.
