# Network & Security Validation Report (Stage 2)

Date: 2026-12-13. Principle: only measured results are displayed; everything
else says “not run”. No security score is fabricated anywhere.

## Server-derived diagnostics (real today)

`POST /api/v1/security/diagnostics` derives, from persisted state only:
device registered with active key, ACTIVE agent-confirmed peer assignment,
gateway-agent freshness (≤120 s heartbeat + WG key), active gateway count.
IPv4/IPv6/DNS/kill-switch/public-IP/threat checks return **`not_run`** from
the server (it cannot observe device egress). Results are audit-logged to
`privacy_events` (aggregates only, no destinations). The Security screen shows
the last-test timestamp from this response.

## On-device probes (new in Stage 2)

`frontend/src/lib/leakProbe.ts` (wired to a Security-screen card):
native tunnel state + handshake epoch + rx/tx counters from GoBackend stats;
IPv4 egress via `api.ipify.org`; IPv6 egress via `api64.ipify.org` (8 s
timeouts, fail-closed to unavailable). Honest limits, stated in UI + code:
egress IPs alone cannot attribute tunnel-vs-leak without the expected gateway
exit IP; DNS leak stays `not_run` (no controlled canary domain exists).
Nothing here was executed on a physical device in this environment — the
probe code paths are typechecked/bundled, not hardware-proven.

## Protection modes

Everyday/Fortress/Max Privacy/Economy persist server-side preferences and
return policy objects (`modeToPolicy`). Enforcement reality, now labelled in
UI: **full-tunnel routing is enforced** (WireGuard `AllowedIPs 0.0.0.0/0, ::/0`
from the provisioned config); kill-switch, threat filtering, local-network
restriction, and data-budget enforcement are **preferences, not active
on-device enforcement**, until their Android implementations ship and are
verified. ThreatSense: no on-device domain filtering exists today — displayed
as not enforced. Wi-Fi Shield: `WiFiShieldManager.kt` is an unwired scaffold
(in-memory trust memory, placeholder captive-portal flow, deprecated
NetworkInfo APIs); no auto-protect is claimed.

## DNS / IPv6 position

Gateway Unbound runs with `log-queries: no` (runbook). Client template
currently allows `::/0`; the runbook requires an explicit recorded IPv6
decision (NAT66 routed prefix **or** block IPv6 at the client) before any
protection claim — still open, still a launch blocker for “no leaks” marketing.

## What “validated” would require

Physical device + provisioned gateway: exit IPv4 == gateway IP, DNS answers
resolved by gateway resolver, IPv6 egress attributed (tunnel or blocked),
kill-switch behaviour with tunnel killed mid-flow. None of that evidence
exists yet; this report deliberately does not invent it.
