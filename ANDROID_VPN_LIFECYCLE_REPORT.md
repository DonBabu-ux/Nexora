# Android VPN Lifecycle Report (Stage 2)

Date: 2026-12-13. Scope: `frontend/android/.../vpn/service/NexoraVpnService.kt`,
`VpnModule.kt`, JS `lib/vpn.ts` + Home callers. Kotlin compile evidence:
`:app:compileDebugKotlin` **BUILD SUCCESSFUL** locally (Gradle 8.8, SDK 35;
only pre-existing WiFiShield deprecation warnings).

## State machine (after Stage 2 fixes)

`DISCONNECTED → CONNECTING → CONNECTED ⇄ RECONNECTING`, plus `DISCONNECTING`,
`ERROR(message)`, `BLOCKED_FAILLOSED` (defined; system “Block connections
without VPN” guidance remains the enforcement path). `stateName`/`running`
companions feed `VpnModule.getStatus` together with live counters
(`rxBytes`, `txBytes`, `handshakeEpochMs`, updated by a 2 s stats sampler
while CONNECTED).

## Audit findings → fixes applied

| # | Finding (pre-fix) | Fix |
|---|---|---|
| L-1 | `connectVpn` rejected calls while CONNECTED/CONNECTING — GeoShift config switches while connected silently kept the old tunnel. | Config switch now tears the current GoBackend tunnel DOWN first, then establishes the new config through the same 15 s handshake gate. |
| L-2 | Network-change re-up reported CONNECTED immediately after `setState(UP)` with no handshake evidence. | Re-up now enters RECONNECTING and must pass `waitForHandshake`; failure tears down and reports ERROR. |
| L-3 | `disconnectVpn` reported DISCONNECTED immediately after requesting DOWN, unconfirmed. | New DISCONNECTING state; polls `getState` until DOWN (3 s budget) before DISCONNECTED; timeout reports ERROR honestly. JS `onDisconnect` additionally polls native state up to 5 s and only then settles the UI. |
| L-4 | No byte/handshake visibility for UI/diagnostics. | Stats sampler + `getStatus` counters + Home ↑↓ display (only when counters exist). |
| L-5 | User-facing notification still branded “NEXORA”. | Channel/title now “Kenya Konnect” (display-only; channel id unchanged `nexora_vpn_channel`). |

## Preserved mechanisms (unchanged)

- Handshake gate U-1 (recent handshake + rx>0 before CONNECTED).
- Process-death restore U-2: last config AES-GCM-encrypted at rest
  (AndroidKeyStore), restored on START_STICKY redelivery; explicit disconnect clears it.
- Network callback U-3; revoke-while-connected watcher U-4 (JS focus check;
  definitive “unregistered” disconnects, “unknown” never does).
- Keystore-backed JS secrets U-6 (`secureSet/Get/Delete`); private keys never logged/sent.
- Foreground-service notification lifecycle; GoBackend socket rebinding on network change.

## Not verified here

Real tunnel up/down transitions, Wi-Fi↔mobile handover, process-death restore,
and revocation-while-connected require a physical device + provisioned gateway
(runbook §8). WiFiShieldManager remains an unwired scaffold with deprecated
NetworkInfo APIs and in-memory-only trusted networks — it is **not** connected
to the service lifecycle and must not be described as active protection.
