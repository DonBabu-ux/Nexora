# Dynamic Splash — Implementation (Batch 1)

Date: 2026-12-13.

## Architecture

Three layers, fastest first:

1. **Native launch window** (`res/drawable/splash_window.xml` + theme
   `windowBackground`): midnight-navy field + centred KK shield vector.
   Instant first frame, no app code needed.
2. **App-level dynamic splash** (`SplashExperience` in RootNavigator):
   full-screen prepackaged poster + identical brand lockup overlay
   (KK shield, Kenya/Konnect wordmark, `VPN • Secure • Global`, pin capsule
   “Change Your IP. Access the World.”). Shows ≥1.7s or until tapped;
   navigation underneath hydrates meanwhile — startup is not blocked on
   network (all artwork is bundled; zero startup requests).
3. **Selection state** (`src/lib/splashSelection.ts`, AsyncStorage):
   first-ever launch → `master`; afterwards a shuffled pool of the 20
   alternatives, excluding the previous splash and the last 10 compositions
   whenever the pool allows; pool reshuffles without the recent-10 set when
   exhausted; state (pool + history + masterShown) persists across restarts.

## Artwork

- Master: `assets/splash/master/master.jpg` (1080×1920) — dotted world map,
  connection routes/nodes, Nairobi-style skyline, Kenyan accent bar.
- Alternatives: `assets/splash/alternatives/alt-01…20-*.jpg` (720×1280),
  20 distinct procedural compositions (city skylines, routes, maps, nodes,
  sunset/minimal/abstract themes) — not recolours: palettes, skylines, node
  fields and layouts differ per seed/theme.
- Manifest: `assets/splash/metadata/manifest.json` (21 entries with
  id/file/title/theme/dimensions). Generator: `assets/branding/generate_assets.py`.
- Total splash payload ≈1.9 MB; bundled with the app (Metro copied 28 assets).

## Files

- `frontend/src/lib/splashSelection.ts` (+ `.test.js`)
- `frontend/src/components/splash/SplashExperience.tsx`
- `frontend/src/app/navigation/RootNavigator.tsx` (overlay wiring)
- `frontend/android/app/src/main/res/drawable/splash_window.xml`,
  `ic_launcher_foreground.xml`, `values/styles.xml`, `values/ic_launcher_background.xml`
- `frontend/assets/splash/**`, `frontend/assets/branding/**`

## Behaviour boundaries

- Splash never gates auth correctness: auth hydration proceeds underneath;
  tapping skips immediately. Authenticated returning users still see a splash
  (brand moment), then land on their previous session.
- No remote images anywhere in the startup path.
