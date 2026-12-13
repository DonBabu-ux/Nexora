# Dynamic Splash — Validation (Batch 1)

Date: 2026-12-13.

## Verified (executed here)

| Check | Result |
|---|---|
| Selection logic unit tests (`splashSelection.test.js`) | **3/3 pass**: first launch = master exactly once; 60 simulated launches never repeat immediately and never reuse within the last 10; reshuffle-on-exhaustion respects recent exclusion |
| Full frontend Jest | **11/11 pass** (incl. splash suite) |
| Typecheck | **pass** |
| Production bundle | **pass**; Metro copied **28 asset files** (21 splash posters + welcome photo + nav icons); splash strings present |
| Android resources + Kotlin compile (`:app:compileDebugKotlin`) | **BUILD SUCCESSFUL** — adaptive icon vectors, `splash_window` layer-list, and theme windowBackground all process cleanly |
| Visual inspection (asset files) | Emblem (512px), master poster, and a sample alternative viewed directly: KK shield legible with ribbon + pink orbit; master shows dotted world map, routes, skyline, Kenyan bar; alternatives are compositionally distinct |

## Not verified (requires physical Android device)

- Actual first-frame native splash appearance and transition into the
  app-level splash.
- Launcher icon rendering/cropping (adaptive safe zone, round mask) on a launcher.
- Splash persistence across real app restarts / reinstall behaviour.
- Startup timing on device.

No screenshot is claimed. Capture commands (device required):
`adb shell am start -n com.nexora.app/com.nexora.app.MainActivity` then
`adb exec-out screencap -p > splash.png` on first launch (master) and after
force-stop/relaunch (alternative, non-repeating). Compare against
`frontend/assets/splash/master/master.jpg` at equal aspect.
