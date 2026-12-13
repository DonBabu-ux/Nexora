# Kenya Konnect — Remaining Work (post Stage 1 + Stage 2 code)

Date: 2026-12-13. Ordered by unblocking value. Nothing below is claimed done.

## P0 — Deployment & physical validation (blocks any “real VPN” claim)

1. **Restore the control plane.** Unsuspend/redeploy the Render service (or
   successor host): production env (strong JWT/DB secrets), MySQL 8.0,
   migrations through `0013`, HTTPS URL wired into the app build
   (`__KENYA_KONNECT_API_BASE_URL__` for dev builds; release host default).
2. **Provision one KE gateway** per `docs/KE_GATEWAY_RUNBOOK.md` (operator
   authorized purchase/host) and issue its agent credential (admin API).
3. **Physical-device runbook §8:** PoP registration → connect (handshake +
   rx/tx evidence) → exit IP == gateway → DNS via gateway → IPv6 decision
   recorded/enforced → disconnect DOWN-confirm → revoke → peer removed →
   restart/network-change recovery → GeoShift switch. Attach evidence to
   `M3_8_GATEWAY_VALIDATION_REPORT.md` / `VPN_CONNECTION_VALIDATION_REPORT.md`.
4. **Android screenshots** (welcome reference comparison + redesigned tabs)
   via `adb exec-out screencap` on that device.

## P1 — Release integrity

5. **Rotate the release signing key.** Replace the committed test-only
   keystore + CI fallback warnings with the real private key (GitHub secrets
   `ANDROID_KEYSTORE_*` already supported). Existing installs will need one
   uninstall/reinstall due to the key change — communicate it.
6. **Push + CI** for the Stage 1/2 changes (currently unpushed by instruction):
   expect backend/agent/frontend jobs + APK publish; verify the rolling
   `latest` release asset again after.
7. **Legal review** of `docs/legal/*` (names updated; substance/support
   channel/entity details need counsel) before store publication.

## P2 — Feature completion on hardware

8. **Private-gateway hardware test:** real user-controlled host completes
   enrolment → verified → connect → rotate credential → revoke; dynamic-IP
   behaviour review.
9. **ISP exits:** per-exit NAT/policy routing on a two-exit test gateway,
   egress-IP proof per exit; then enable selection confidently.
10. **Multi-hop:** preprovision `wg-link0` interfaces per runbook addition,
    prove entry→exit forwarding + fail-closed link loss with packet capture;
    keep off by default.
11. **Wi-Fi Shield wiring:** replace deprecated NetworkInfo flow with
    ConnectivityManager capabilities, persist trusted-network hashes,
    captive-portal UX; only then expose auto-protect in UI.
12. **DNS canary + kill-switch enforcement:** controlled test domains +
    Android always-on/block-without-VPN guidance verification, so leak
    checks can report attributed pass/fail instead of `not_run`.

## P3 — Optional / future

13. **Google sign-in** (only if pursued): Firebase project for
    `com.nexora.app`, debug+release SHA-1s (after step 5), Web client ID,
    backend ID-token verification issuing existing sessions — see
    `FIREBASE_CONFIGURATION_REPORT.md`. No credentials exist today.
14. **Password reset:** token-based flow (hashed, expiring, emailed) — no
    endpoint exists today; forgot-password currently explains this.
15. **Historical-docs banners** and release-asset dual-publish rename
    (Stage B of `KENYA_KONNECT_REBRANDING_REPORT.md`), health-sample
    retention/TTL, per-gateway agent rate limits at the proxy.

## Batch 3 addendum (2026-12-13)

Completed since the original list: exit-IP geolocation verification on Home,
Network search/favourites/recently-used, Android VPN-settings (lockdown)
shortcut, WiFiShieldManager wired into the service lifecycle (scaffold
limits remain), connection-history endpoint + Profile list, Kotlin lifecycle
fixes (config-switch teardown, handshake-gated reconnect, confirmed
disconnect, live counters).

Still the P0 path — unchanged and now the only gate to production claims:
restore the suspended backend → provision one real KE gateway → physical
Android runbook §8 evidence (handshake, exit IP, DNS, IPv6) → screenshots.
Also pending: push + CI for the Batch 1–3 commits (held per instructions),
release signing-key rotation, legal review, DNS canary, kill-switch
hardware proof.
