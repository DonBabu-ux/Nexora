# Kenya Konnect — UI Audit (Stage 1)

Date: 2026-12-13. Scope: repository/frontend inspection before the Stage 1 redesign.

## Structure found

- React Native 0.74.5 + TypeScript (`frontend/`), Metro root `frontend/`, entry `index.js` → `src/App.tsx` → `RootNavigator`.
- Navigation: native-stack auth flow (Welcome/Login/Signup, from the prior stage) and bottom tabs — Home, Network, Security, Profile — plus Plans on the root stack. Four destinations preserved throughout.
- Screens: `HomeScreen`, `NetworkScreen`, `SecurityScreen`, `ProfileScreen`, `PlansScreen`, auth screens under `src/features/authentication/`.
- Shared primitives: `Button`, `Card`, `Screen`, `Input`, `Text` under `src/components/`.

## Findings (pre-redesign state)

| # | Finding | Evidence |
|---|---|---|
| U-1 | Single static dark theme; pink accent (`#FF4F8B`); no light theme | `src/theme/colors.ts` had one exported palette; all screens imported it directly. |
| U-2 | Flat generic cards | `Card` was a flat bordered rectangle (14–20dp radius), no translucency/shadow layering. |
| U-3 | Text-only tab bar, full-width strip | `RootNavigator` used text labels only, `height: 64` flat bar, no icons, no floating treatment. |
| U-4 | Home had no visual centerpiece | Connect was a standard rectangular button inside a status card; no duration/latency/protection summary row; no quick actions. |
| U-5 | No icon system | No icon-library dependency in `package.json`. Auth screens had bespoke inline SVGs (prior stage); tab screens had none — headings were placeholder text. |
| U-6 | Animations unused | Reanimated + Gesture Handler were installed (and continue to be used by navigation internals) but app code used no `LayoutAnimation`/shared values/gestures. |
| U-7 | Hard-coded dark surfaces | Screens used literal `#0E1419` panels in places, so a future light theme could not be token-driven. |
| U-8 | Safe-area handling partial | `SafeAreaProvider` present; tab bar ignored bottom inset. |

## Dependencies relevant to UI

- `react-native-reanimated` 3.15.5, `react-native-gesture-handler` 2.20.2 (pinned, RN 0.74.5-compatible), `react-native-svg` 15.7.1, `react-native-safe-area-context` 4.10.9.
- No icon font/library dependency. Decision (see implementation report): build one small custom SVG icon set on the already-pinned `react-native-svg` instead of adding `lucide-react-native`, avoiding new native-compatibility risk under the repo's exact-version pinning rules. Icons are original geometric strokes, rendered as vector components — no emoji, no placeholder glyphs.

## What was already good (preserved)

- Truthful connection copy (“No fake connected state”), handshake-gated native status reporting, guest-mode guards, typed API errors with retry, device registration/PoP, GeoShift. The redesign changed presentation and theming only.

## Batch 1/2 addendum (2026-12-13)

Findings U-1…U-8 are addressed: tokenised light/dark themes, glass cards,
floating icon tab bar, centred Home control, custom SVG icon system
(`AppIcon`), Reanimated/Gesture usage, inset-aware navigation. Remaining
from the original audit: **on-device visual verification** (no emulator/
physical device in this environment) — see DYNAMIC_SPLASH_VALIDATION.md
and the UI implementation report addendum.
