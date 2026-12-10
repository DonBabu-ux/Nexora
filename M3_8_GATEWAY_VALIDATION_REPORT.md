# NEXORA M3.8 — First Kenya Gateway Deployment & Android Validation Report

**Date:** 2026-12-10
**Outcome: NO-GO for operational deployment — CONDITIONAL GO for controlled
testing once the two external prerequisites below are met.**

No infrastructure was purchased or changed in this milestone. No claim of
real tunnel connectivity is made. What was completed is everything that can
be completed in the development environment: the prioritized Android fixes
(U-1…U-5), a tested sudo-scoped agent driver option, and an exact-command
operator runbook (`docs/KE_GATEWAY_RUNBOOK.md`).

## Blockers (concrete, external to the codebase)

| # | Blocker | What unblocks it |
|---|---|---|
| B-1 | **No VPS exists.** No host, IP, or credentials were provided, and purchasing infra automatically is prohibited. | Operator provisions one small Ubuntu VPS per `docs/KE_GATEWAY_RUNBOOK.md` §0–2 (1–2 vCPU / 1–2 GB RAM is sufficient for testing) |
| B-2 | **No physical Android validation possible here.** This environment is a phone-hosted Linux sandbox with no APK install path, no `VpnService` permission grant, and no `wg` binary. | Operator installs the CI-built APK on a physical device and runs runbook §8 |
| B-3 | Control-plane public URL not yet deployed for this gateway (`frontend/src/lib/config.ts` still points at a placeholder host). | Deploy backend (MySQL 8.0, migrations through 0008), set `API_BASE_URL`, rebuild APK |

Until B-1…B-3 clear, the honest status of every M3.8 acceptance criterion
(gateway up, agent live, Android tunnel, exit-IP/DNS/IPv6 verification,
disconnect/revocation on a real peer, restart/network-change recovery) is
**prepared but unproven**.

## What was implemented this milestone (U-1…U-5)

Android issues from `M3_7_VALIDATION_REPORT.md`, prioritized as instructed.
Android/Kotlin changes are **not compiled in this environment** (no Android
SDK/Gradle here); WireGuard API signatures were verified against the actual
`com.wireguard.android:tunnel:1.0.20230706` AAR with `javap`, TypeScript was
syntax-checked, and the GitHub Actions APK build on push is the compile gate.
Device behaviour remains unproven until B-2.

### U-1 — Handshake truth (`NexoraVpnService.kt`)
`CONNECTED` is now reported only after GoBackend statistics confirm a peer
handshake: poll `getStatistics()` for up to 15 s requiring
`latestHandshakeEpochMillis()` within the connect window **and** `rxBytes > 0`.
On timeout the tunnel is torn down and state becomes `ERROR` with a
gateway-unreachable/UDP-blocked message; the UI surfaces that message
instead of a bare ERROR. Interface-up alone no longer implies connected.

### U-2 — Process-death recovery (`NexoraVpnService.kt`)
Last successful config is persisted AES-GCM-encrypted (AndroidKeyStore,
alias `nexora_tunnel_config_key_v1`) in app-private prefs. On
`START_STICKY` redelivery after process death the service restores and
re-connects it. Explicit user disconnect clears the persisted config (no
surprise auto-reconnect). Falls back to no-restore if decryption fails.

### U-3 — Network-change handling (`NexoraVpnService.kt`)
`ConnectivityManager.NetworkCallback` registered in `onCreate`/unregistered
in `onDestroy`. On network-available it checks tunnel state and re-ups the
tunnel with the last config if GoBackend reports DOWN. (GoBackend rebinds
underlying sockets itself; this covers the ended-up-down case.)

### U-4 — Revoke while connected (`HomeScreen.tsx`)
On screen focus the app re-checks registration definitively; if the device
is now unregistered/revoked while CONNECTED/CONNECTING, it disconnects the
native tunnel, ends the server session, and shows why. Check failures
(“unknown”) never disconnect.

### U-5 — Session binding (`LoginScreen.tsx`)
Login now sends the stored `deviceId` when present, so sessions are
device-bound and revocation invalidates them (auth middleware enforces
device status for bound sessions). If that device was revoked, the bound
login is refused 403 and the app retries once unbound so the user can still
sign in and reset identity from Profile; VPN connect stays blocked.

### U-6 — Android Keystore secret storage (`VpnModule.kt`, `deviceRegistration.ts`)
Native `secureSet/secureGet/secureDelete`: AES-GCM with AndroidKeyStore key
(alias `nexora_secret_store_v1`) in app-private prefs. WG private key and
Ed25519 PoP secret now written there when the native module is present;
pre-existing AsyncStorage values migrate on first read and are deleted from
AsyncStorage. Keystore invalidation reads as “absent” → identity regenerates
instead of crashing. No-native builds fall back to AsyncStorage (dev only).

### Also: agent least-privilege `wg` (`gateway-agent`)
New `WG_USE_SUDO=true` option runs fixed argv `sudo -n wg …` under a scoped
sudoers rule (runbook §7); driver re-validates key/address inputs itself.
10/10 agent tests pass, incl. injection inputs never reaching `execFile`.

## Prepared but not executed — exact deployment commands

`docs/KE_GATEWAY_RUNBOOK.md` contains the full operator runbook with the
effect of every command stated: inspection → packages → forwarding/nftables
(default-drop, UDP/51820 + SSH only) → `wg0` (key generated on-host, zero
persisted peers) → Unbound on `10.66.0.1` with query logging **off** →
gateway registration + one-time credential issuance → agent install
(`MOCK_WG=false`, `WG_USE_SUDO=true`, env `0600`) → verification (§8) →
rollback (§9). Cross-reference checklist: `docs/KE_FIRST_GATEWAY_CHECKLIST.md`.

## Rollback instructions (summary; full §9 in runbook)

Stop/disable the agent → revoke its credential (admin API) → set the server
`status='draining'` so selection stops → `wg-quick down wg0` → flush the
`inet nexora` nft table → remove sysctl forwarding. No schema changes are
part of gateway deployment; DB rollback is not required.

## Tests actually run this milestone

```bash
npm --prefix backend test
#   → 15 pass, 0 fail (unchanged; M3.7 suites)
npm --prefix gateway-agent test
#   → 10 pass, 0 fail (9 prior + sudo-argv/driver-input-rejection test)
# TypeScript transpile syntax check (changed frontend files):
#   vpn.ts, deviceRegistration.ts, HomeScreen.tsx, LoginScreen.tsx → all OK
# WireGuard API verification (downloaded tunnel-1.0.20230706.aar, javap):
#   Backend.getStatistics(Tunnel); Statistics.peers()/peer(Key);
#   PeerStats.rxBytes()/txBytes()/latestHandshakeEpochMillis() — as used.
```

**Not run / not claimed:** Kotlin compilation (no Android SDK here — CI APK
build on push is the gate), live `wg` mutations (no binary/host), physical
Android tunnel/traffic/DNS/IPv6 tests, gateway restart recovery on real host.

## Remaining security gaps (unchanged unless noted)

- U-1…U-6 code implemented this milestone but **device-unproven**; U-7
  (FGS start timing on Android 12+) still to observe on hardware.
- Kill-switch / leak enforcement is M4 (system “Block connections without
  VPN” guidance only); IPv6 policy decision required at gateway setup
  (runbook §3) — do not claim leak protection until measured.
- Agent host privilege model: scoped sudoers implemented; the alternative
  (unit as root) must be an explicit, recorded decision if sudo path fails.
- Prior accepted items carry over: credential-hash-as-HMAC-key (A-4),
  agent poll vs global rate limit (A-5), Redis-backed registration nonces
  before multi-instance control plane.

## Outcome

**NO-GO for operational deployment. CONDITIONAL GO for controlled testing**
once B-1…B-3 are satisfied by the operator: provision the single KE VPS,
deploy the agent with the runbook, install the APK on a physical device, and
execute runbook §8 (real handshake → exit IP = gateway → DNS → disconnect
teardown → revocation removes peer → restart/network-change recovery).
Record those outputs as an addendum here before any user traffic. Production
(DE/US, customer traffic) remains out of scope for M3.8.
