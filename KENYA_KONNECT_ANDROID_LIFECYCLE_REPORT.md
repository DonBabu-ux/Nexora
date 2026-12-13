# Kenya Konnect — Android Lifecycle Report (Batch 3)

Date: 2026-12-13. Supersedes the Stage 2 lifecycle report's "before" column;
the fixes below are implemented and compile-verified locally.

## Fixes landed in Batch 3 (Kotlin + JS)

1. **Config switching while connected** — was silently rejected keeping the
   old tunnel; now tears down GoBackend first, then establishes the new
   config through the same handshake gate.
2. **Network-change reconnect** — was reporting CONNECTED on interface-UP;
   now RECONNECTING + `waitForHandshake` re-verification, teardown + ERROR
   on failure.
3. **Disconnect truth** — new DISCONNECTING state; DOWN is polled/confirmed
   (3 s budget) before DISCONNECTED is reported; unconfirmed teardown
   surfaces ERROR. JS `onDisconnect` polls native state up to 5 s and only
   then settles UI + ends the server session.
4. **Live counters** — 2 s stats sampler publishes rx/tx/handshake;
   `getStatus` exposes them; Home shows native ↑↓ + handshake time.
5. **WiFiShield wiring** — manager now starts/stops with the VPN service
   (autonomous reconnect-from-persisted-config path). Still scaffold-grade:
   in-memory trusted networks, deprecated NetworkInfo detection, placeholder
   captive-portal flow. Not claimed as automatic protection.
6. **Lockdown shortcut** — `openVpnSettings()` native method + Security
   button to Android security settings (OS-level “Block connections without
   VPN” remains a user-enabled system setting, labelled as such).

## Preserved (re-verified by inspection)

Handshake gate U-1 · encrypted persisted-config restore U-2 (explicit
disconnect clears it) · network callback U-3 · revoke-while-connected U-4 ·
device-bound sessions U-5 · Keystore secrets U-6 · START_STICKY foreground
service · notification now Kenya Konnect-branded (channel id unchanged).

## Compile evidence

`:app:compileDebugKotlin` **BUILD SUCCESSFUL** locally (Gradle 8.8 + SDK 35,
2m22s incremental; only pre-existing WiFiShield deprecation warnings).
Behavioural proof (real UP/DOWN transitions, process death, Wi-Fi↔mobile
handover, revocation mid-tunnel) still requires a physical device — see
`VPN_CONNECTION_VALIDATION_REPORT.md`.
