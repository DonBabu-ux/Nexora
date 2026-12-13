# Kenya Konnect — Logo Assets (Batch 1)

Date: 2026-12-13. Generator: `frontend/assets/branding/generate_assets.py`
(procedural PIL artwork, reproducible offline; re-run to regenerate).

## Inventory

| Asset | File(s) | Notes |
|---|---|---|
| Primary emblem (transparent) | `assets/branding/logo/emblem-1024.png`, `emblem-512.png`, `logo-primary.svg`, `logo-transparent.svg` | KK shield, ribbon, pink orbit |
| Compact emblem | `emblem-compact-256.png`, `logo-compact.svg` | No-orbit variant for dense layouts |
| Wordmarks | `wordmark-dark-bg.png/.svg`, `wordmark-light-bg.png/.svg`, `wordmark-transparent.png` | Kenya white/navy + Konnect pink |
| Dark tests | `wordmark-dark-bg.*`, `logo-dark-bg.svg` | Silver edge on navy |
| Light tests | `wordmark-light-bg.*`, `logo-light-bg.svg` | Navy Kenya text on cool white |
| Monochrome | `logo-mono-white.png`, `logo-mono-black.png`, `logo-mono.svg` | Single-colour, no ribbon/orbit colours |
| Navigation | `logo-navigation-128.png`, `logo-navigation.svg` | Compact emblem, min-size safe |
| Splash emblem | `splash-emblem-1024.png` | Transparent master emblem for splash overlays |
| In-app vector | `src/components/auth/BrandLogo.tsx` | Same geometry as PNG master; used by splash/auth/Home |
| Android adaptive foreground | `res/drawable/ic_launcher_foreground.xml` | Shield+KK+ribbon+orbit vector, 108dp viewport, emblem inside the 66dp safe zone |
| Android adaptive background | `res/values/ic_launcher_background.xml` | Midnight navy `#050D1F` |
| Legacy launcher PNGs | `res/mipmap-{mdpi..xxxhdpi}/ic_launcher.png` + `_round.png` | Generated 48–192px, navy field + emblem (covers API 24/25; densities were previously empty) |

## Verification performed

- Emblem visually inspected at 512px (shield, KK, ribbon order, orbit legible).
- Bundle includes the assets (Metro copied 28 asset files incl. splash set).
- Adaptive icon + `splash_window` drawable compile under `:app:compileDebugKotlin`
  resource processing (BUILD SUCCESSFUL).
- **Not verified:** on-device launcher rendering/cropping (no physical device
  here). Safe-zone geometry follows adaptive-icon guidance (66dp centre);
  confirm visually on hardware, including round-icon masking.
