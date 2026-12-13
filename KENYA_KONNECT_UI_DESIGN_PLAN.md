# Kenya Konnect — UI Design System Implementation Plan

Date: 2026-12-13
Reference direction: premium futuristic networking — soft neumorphism +
controlled glassmorphism, layered translucent surfaces, large rounded panels,
asymmetric curves, ambient shadows, dimensional minimal icons, refined
typography, premium light **and** dark themes. The reference's *visual
language* is adopted; its file-manager content/layout is not.

## 1. Inspection findings (existing frontend)

- React Native 0.74.5 + TypeScript; navigation: native-stack (auth) + bottom
  tabs (Home/Network/Security/Profile) + Plans pushed on root stack.
- Theme today: one static dark palette (`src/theme/colors.ts`, pink accent),
  shared primitives (`Button`, `Card`, `Screen`, `Input`, `Text`). No light
  theme, no neumorphism/glass surfaces, tab bar is a flat full-width strip.
- `react-native-reanimated` 3.15.5 and `react-native-gesture-handler` 2.20.2
  are installed and pinned; Reanimated Babel plugin already configured.
  `react-native-svg` 15.7.1 available for dimensional icons.
- All networking behaviour is real and must be preserved verbatim:
  device registration/PoP, handshake-gated CONNECTED state, GeoShift,
  guest-mode guards, typed API errors. This redesign changes presentation only.

## 2. Design tokens

New `src/theme/ThemeContext.tsx` provides persisted (`AsyncStorage`)
`dark | light` modes with token sets:

| Token | Dark | Light |
|---|---|---|
| `bg` | deep navy `#070B14` | cool white `#E9EEF7` |
| `header` | `#0D1424` | `#FFFFFF` |
| `surface` | translucent white 6% over navy | frosted white 75% |
| `surfaceMuted` | `#141C31` (lavender-charcoal) | pale lavender `#DFE6F5` |
| `border` | white 10% | navy 12% |
| `text / muted / dim` | white / `#A7B4CC` / `#6E7FA3` | navy `#0D1B33` / `#52637E` / `#8494B0` |
| `accent` | electric blue `#4C8DFF` | `#2F6BFF` |
| `lavender` | `#A9A3E3` | `#6D6AE0` |
| `onAccent` | deep navy (on electric blue) | white (on royal blue) |

Legacy `colors` export remains as the dark default so nothing unmigrated
breaks; screens/components migrate to `useTheme()` incrementally. Auth/welcome
screens keep their separate always-dark `brandColors` (by design).

## 3. Component changes

- `Card` → glass panel: translucent surface, hairline border, 24dp radius,
  ambient shadow from theme tokens.
- `Button` → pill radius, electric-blue primary with `onAccent` text,
  theme-aware ghost/danger.
- `Input`, `Screen`, `Text` primitives → theme tokens.
- New `ThemeProvider` + Profile “Appearance” toggle (persisted).
- App root gains `GestureHandlerRootView` (Reanimated gestures require it).

## 4. Navigation

- Four tabs retained (Home/Network/Security/Profile), no duplicate bars.
- Floating tab bar: absolute, side/bottom insets, 32dp radius, translucent
  surface, hairline border + ambient shadow, custom SVG icons (home, globe,
  shield, person) + labels, electric/royal-blue active tint.
- Headers move to theme `header` surface.

## 5. Home screen (visual centerpiece)

Layout (top→bottom): brand line → large circular Connect/Disconnect control
(concentric rings, power glyph, Reanimated press spring + subtle pulse only
while connected) → state headline → selected gateway/location → data row
(duration observed locally, latency only if the API measured it, protection
mode, session) → connection card (existing honest status copy) → quick-access
chips (Network/Security/Profile) → quick-actions bottom sheet (Reanimated
spring + pan-to-dismiss). All existing handlers (connect/disconnect/device
checks/U-4 revoke watcher/guest guards) are preserved unchanged; new data
comes only from existing endpoints (`/network/status`, `/security/status`)
and is shown as “—” when absent. No mock values.

## 6. Network / Security / Profile / Plans

Token migration only (plus Profile appearance toggle and Network ownership
labels from the RouteShift work). No behavioural changes.

## 7. Animation budget

- Press springs on the connect control; one opacity pulse loop **only** while
  CONNECTED; `FadeInDown` entrances on Home cards; sheet spring + pan dismiss.
- No continuous decorative animation elsewhere; respects reduced-motion by
  keeping amplitudes small and durations short.

## 8. Verification gates

1. `npm run typecheck` clean.
2. Jest suites pass (api errors, guest lifecycle).
3. Production Metro bundle builds; new strings present; no `localhost:8081`.
4. Full CI (backend/agent/frontend bundle + APK) green after push.
5. Screenshot on a physical device still required for pixel sign-off
   (no emulator/device in the source environment).
