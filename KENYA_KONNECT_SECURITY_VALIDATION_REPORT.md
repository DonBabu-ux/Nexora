# Kenya Konnect — Security Validation Report (Batch 3)

Date: 2026-12-13. No security score is manufactured anywhere in the app.

## What is actually enforced today

| Capability | Reality |
|---|---|
| Full-tunnel routing | ✅ WireGuard config `AllowedIPs 0.0.0.0/0, ::/0` (provisioned configs) |
| Device identity | ✅ PoP registration, one-active-key-per-account, revoked tombstones, session device-binding rechecks |
| Gateway provisioning integrity | ✅ HMAC + nonce replay store, strict payloads, ack-before-config, sync reconciliation |
| Server diagnostics | ✅ Real persisted-state checks with timestamps; everything else `not_run` |
| On-device probes | ✅ Tunnel stats (handshake/bytes), IPv4/IPv6 egress observed + IP-geolocation (approximate, labelled) |
| Kill switch | ⚠️ OS-level only: app links to Android VPN/security settings for “Block connections without VPN”; app-level disconnect handling is separate and labelled so |
| ThreatSense filtering | ❌ Not enforced on-device; UI says so |
| Wi-Fi Shield auto-protect | ⚠️ Manager wired into service lifecycle this batch, but detection/trust/captive-portal remain scaffold (deprecated APIs, in-memory trust) — not claimed automatic |
| DNS leak attribution | ❌ `not_run` (no canary domain); gateway Unbound has query logging off by design |

## Mode policy honesty

Everyday/Fortress/Max Privacy/Economy persist preferences and return policy
objects; the UI now states plainly that only full-tunnel routing is enforced
today and the remaining flags are requested preferences until their on-device
enforcement ships and is verified.

## Validation still required (hardware)

Exit-IP == gateway IP per country, DNS resolution via gateway resolver,
IPv6 egress attribution (tunnel vs. blocked), kill-switch behaviour with the
tunnel killed mid-flow, Wi-Fi→mobile handover without cleartext. Until those
measurements exist on a physical device + real gateway, leak/protection
claims stay at “not run” — by design.
