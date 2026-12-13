# Kenya Konnect — Welcome/Auth Delivery Report

Date: 2026-12-13
Scope: exact welcome recreation (from the written design specification), separate
login/registration screens in the same design language, four entry options, and
diagnosis/fix of the 503 login error. The rest of the app UI (Home, Network,
Security, Profile, Plans) was **not** redesigned; only guest-mode guards and the
visible product name were touched there.

> Important context: the reference image itself was **not attached to this
> session** (no image file exists in the workspace and this model cannot receive
> one here), so the layout below follows the prompt's written specification
> element-by-element. An Android screenshot could not be captured in this
> environment (see §7) — pixel-for-pixel equivalence with the reference is
> therefore **not claimed**.

---

## 1. Files created or modified

### Created

| File | Purpose |
|---|---|
| `frontend/src/features/authentication/WelcomeScreen.tsx` | Full-screen welcome screen in the specified order |
| `frontend/src/components/auth/BrandLogo.tsx` | K emblem with Kenyan ribbon + shield/lock (SVG) |
| `frontend/src/components/auth/WelcomeBackground.tsx` | Photo background + navy fades |
| `frontend/src/components/auth/AuthActionButton.tsx` | Pill buttons: green / outline / white, icon slot, loading |
| `frontend/src/components/auth/AuthIcons.tsx` | Mail, user-plus, guest, shield-check, chevron, Google “G” |
| `frontend/src/components/auth/AuthTextField.tsx` | Labelled field with Show/Hide password toggle + inline errors |
| `frontend/src/components/auth/AuthScaffold.tsx` | Shared login/register chrome: back, mini brand, card, error/notice banners, retry |
| `frontend/src/components/auth/SecurityTrustPanel.tsx` | “Trusted. Secure. Built for You.” panel |
| `frontend/assets/kenya-konnect-welcome.jpg` | Nairobi blue-hour photograph (see §8 for licence/limits) |
| `frontend/assets/ATTRIBUTION.md` | Photo credit + CC BY-SA 4.0 terms, replacement note |
| `frontend/src/lib/api.test.js` | API error-mapping tests (503 HTML, 401 JSON, network failure) |
| `frontend/src/store/authStore.test.js` | Guest-session lifecycle tests |
| `KENYA_KONNECT_AUTH_WELCOME_REPORT.md` | This report |

### Modified

| File | Change |
|---|---|
| `frontend/src/app/navigation/RootNavigator.tsx` | Auth stack now starts at `Welcome` (header hidden); a guest session enters the tab app |
| `frontend/src/store/authStore.ts` | `mode: 'account' \| 'guest'`, `enterGuest()`, account sign-in supersedes guest |
| `frontend/src/lib/storage.ts` | Guest-session storage (new key); existing `nexora_*` account keys unchanged |
| `frontend/src/lib/api.ts` | Typed `ApiError` with status/code/retryable; HTML 5xx and network/timeout failures mapped to honest messages (§2) |
| `frontend/src/features/authentication/LoginScreen.tsx` | Rebuilt in the new design language; validation, password visibility, forgot-password (honest), retry; device-bound login U-5 behaviour preserved |
| `frontend/src/features/authentication/SignupScreen.tsx` | Rebuilt; full name, confirm password, visibility toggles, Terms checkbox with working legal links, retry-resume after register |
| `frontend/src/App.tsx` | Wrapped in `SafeAreaProvider` |
| `frontend/src/theme/colors.ts` | Added separate `brandColors` palette; existing app theme untouched |
| `frontend/src/features/home/HomeScreen.tsx` | Visible brand → “KENYA KONNECT”; guest cannot connect/register device (guarded, no authenticated calls) |
| `frontend/src/features/network/NetworkScreen.tsx` | Guest: no inventory/switch calls, controls disabled with explanation |
| `frontend/src/features/security/SecurityScreen.tsx` | Guest: no diagnostics/preference calls |
| `frontend/src/features/profile/ProfileScreen.tsx` | Guest profile card (create account / log in / exit); account profile also shows locally stored display name |
| `frontend/src/features/payments/PlansScreen.tsx` | Guest cannot load plans or start checkout |
| `frontend/src/types/tweetnacl.d.ts` | Comment brand name |
| `frontend/app.json` | `displayName` → “Kenya Konnect” (technical `name` unchanged) |
| `frontend/android/app/src/main/res/values/strings.xml` | `app_name` → “Kenya Konnect” (package id `com.nexora.app` unchanged) |
| `backend/src/routes/legal.routes.js` | Legal page `<title>` brand → Kenya Konnect |

Nothing was pushed to GitHub. Technical identifiers (package id, Kotlin
packages, `NexoraVpn` module, `nexora.device.register.v1:` PoP prefix,
`x-nexora-*` agent headers, storage keys, DB/env names) are unchanged.

---

## 2. The 503 login error — root cause (measured)

The app pointed at `https://nexora-control-plane.onrender.com`. Probing that
host from here returns, for **every** path including `/health`:

```
HTTP/2 503
x-render-routing: suspend
content-type: text/html

<title>Service Suspended</title>
This service has been suspended.
```

**Root cause: the deployed Render service is suspended.** The request never
reaches Express, the auth routes, or MySQL — Render's routing layer answers
503 with an HTML page before any application code runs. It is not a bug in
`POST /api/v1/auth/login`, not a database error, and not an app bug. (The old
client code turned that HTML into the useless message `Request failed (503)`.)

What was fixed in code:

- `src/lib/api.ts` now classifies failures: hosting-layer HTML 5xx →
  “Kenya Konnect is temporarily unavailable. Please try again shortly.”;
  network failures → “Could not reach Kenya Konnect…” (retryable); timeout →
  retryable; 429 → “Too many attempts…”; JSON API errors keep the server's
  message/code (e.g. 401 Invalid credentials, not retryable). Login and
  registration show a **Retry** button only for retryable failures.
- No fake success, no bypass, no invented endpoint. Login still goes through
  the real `POST /api/v1/auth/login`, including the existing device-binding
  behaviour.

What only the operator can fix: **unsuspend/redeploy the Render service** (or
host the control plane elsewhere), set the production env from
`backend/.env.example` (DB, strong JWT secrets, `NODE_ENV=production`), run
`npm run migrate`, and — if the hostname changes — update
`CONFIG.API_BASE_URL` in `frontend/src/lib/config.ts`. Until then, login and
registration honestly report unavailability on a real device, while guest
mode (below) still works offline.

## 3. Does login work against the real backend?

Not yet — it cannot, because the backend is suspended (§2). The client path is
implemented against the existing API contract and verified locally (typecheck,
unit tests, production bundle), but a live sign-in was **not** performed and is
not claimed. After the service is unsuspended: install the release APK, log in
with a registered account; the existing device-bound-session fallback (U-5) is
preserved in `LoginScreen.tsx`.

## 4. Does account registration work?

Same backend limitation. The screen now collects full name, email, password +
confirmation (min 10 chars, matching the backend schema), requires the Terms
checkbox, then calls the existing `POST /api/v1/auth/register` followed by
`/auth/login` (with resume-on-retry so a network failure between the two does
not re-register). Known limitation: `vpn_users` has no display-name column and
the current register schema ignores unknown fields, so the full name is
currently retained only in the local session (immediate profile display) and is
not persisted server-side. Persisting it needs an additive migration — not
silently invented here.

## 5. Google sign-in — configured?

**No.** There is no Google OAuth anywhere in the repo: no Android Google
Sign-In client/dependency, no OAuth client IDs, no backend endpoint to verify a
Google ID token, no redirect handling. “Continue with Google” therefore shows
an explicit “not configured in this build yet” notice and never simulates
success. To enable it for real: create an Android OAuth client
(package `com.nexora.app` + signing SHA-1s for debug/release) and a Web client
ID for ID-token audience checks, add a backend
`POST /api/v1/auth/google` that verifies the token against Google's certs and
issues the existing session shape, and add the native sign-in dependency under
the repo's exact-version pinning rules. That is a separate, deliberate change.

Forgot password is in the same honest state: the backend has **no**
password-reset endpoint, so the link explains that reset is not enabled in
this build instead of pretending an email was sent.

## 6. Guest access

Implemented as a **local-only guest session** (`authStore.enterGuest`, persisted
under a new storage key; account keys untouched). Guests see Home/Network/
Security/Profile tabs with restrictions enforced in code, not just visually:

- Home: Connect disabled; device registration/checks are not called; banner offers sign-in.
- Network: no gateway inventory or GeoShift calls; switch disabled.
- Security: no diagnostics or mode-saving calls.
- Profile: dedicated guest card (Create account / Log in / Exit guest mode); no account or billing data.
- Plans: no plan load, no checkout.

A guest session never fabricates an account, device, or connection state, and
signing into a real account supersedes/clears it (covered by tests).

## 7. Android screenshot

**Not captured.** This environment has no Android device, no `adb`, no emulator
package/system images (and no KVM), ~5 GB free disk, and phone CPU/RAM limits;
the earlier question asking permission to push for a CI emulator screenshot was
left unanswered, and nothing has been pushed. I will not claim pixel
equivalence with the reference on that basis.

To capture it on a real device (2 minutes):

```bash
# release (bundled) or debug + Metro, then:
adb shell am start -n com.nexora.app/com.nexora.app.MainActivity
adb exec-out screencap -p > welcome-device.png
# compare against the reference at the same resolution/aspect
```

With explicit permission to push, the same capture can be automated in GitHub
Actions (emulator job → install APK → `adb exec-out screencap` → upload
artifact) but it has **not** been run.

## 8. Background photograph — what it is and its limits

The first generated-image attempts failed (`Invalid credential` from both
image providers) and the reference image was not present in the workspace.
Compositing separate Nairobi/Mount Kenya photographs with PIL produced visible
rectangular seams, so that approach was abandoned rather than shipped.

`kenya-konnect-welcome.jpg` is a single genuine photograph — Daniel Case's
blue-hour Nairobi towers (Wikimedia Commons, **CC BY-SA 4.0**; see
`frontend/assets/ATTRIBUTION.md`) — cropped to portrait and graded toward navy.
It gives the deep navy/blue-hour sky, warm cloud light, Nairobi towers and dark
foreground vegetation. Limitations, honestly:

- It does **not** contain Mount Kenya. No licensable single frame combining
  Nairobi + Mount Kenya was found (the well-known combined frames are
  © Osman Siddiqi / agency stock). If a licensed combined artwork or the
  original reference asset becomes available, drop it in as
  `frontend/assets/kenya-konnect-welcome.jpg` — no code change needed.
- CC BY-SA: the cropped/graded derivative is distributed under CC BY-SA 4.0.
  For a fully proprietary binary, replace it with an owned/licensed photo
  (path above) before distribution.

## 9. Tests performed (actual results)

| Check | Result |
|---|---|
| Backend unit tests (`cd backend && npm test`) | **17/17 pass** |
| Frontend typecheck (`npm run typecheck`) | **pass** |
| Frontend Jest (new: `api.test.js`, `authStore.test.js`) | **6/6 pass** — HTML-503 mapping, 401 preservation, network failure, guest lifecycle |
| Production JS bundle (`react-native bundle --platform android --dev false`) | **pass**; 7 assets copied incl. `assets_kenyakonnectwelcome.jpg`; bundle contains the new welcome/login strings; **0** occurrences of `localhost:8081` |
| Live backend probe (health/login) | **503 Service Suspended** from Render routing layer (§2) — re-measured 2026-12-13 |
| Android screenshot / physical-device login | **not performed** (§3, §5, §7) |

## 10. Remaining configuration / next steps

1. Unsuspend or replace the Render control-plane service; set env; run migrations (§2).
2. Capture the welcome screenshot on a device (commands in §7) and fine-tune spacing/crop against the reference at equal resolution.
3. Decide on the background licence: keep CC BY-SA with attribution, or swap in an owned/licensed combined Nairobi + Mount Kenya asset (§8).
4. Google OAuth and password reset: implement for real per §5, or keep the honest “not configured” states.
5. Persist display name server-side (additive migration) if the full-name field should survive re-login.
6. The broader rebrand/RouteShift document set now exists (`KENYA_KONNECT_REBRANDING_REPORT.md`, `ROUTESHIFT_GATEWAY_OWNERSHIP.md`, `ROUTESHIFT_IMPLEMENTATION_ROADMAP.md`, `ROUTESHIFT_SECURITY_REQUIREMENTS.md`); legal substantive review and the staged technical-identifier migration remain as separate approvals, and technical identifiers stay frozen until then.
