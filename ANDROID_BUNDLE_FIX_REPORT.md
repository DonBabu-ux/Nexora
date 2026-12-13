# ANDROID BUNDLE FIX REPORT

**Status:** root cause identified and fixed; verification results recorded below.
**Date:** 2026-12-13
**Scope:** React Native Android JavaScript bundling + development-server configuration.
**Package ID (unchanged):** `com.nexora.app`

---

## 1. Root cause

### 1.1 Primary cause — the published APK was a *debug* build with no JavaScript bundle

The APK that was published on the GitHub Release page and installed on the
physical device was produced by:

```
gradle assembleDebug
```

In React Native 0.74.5 the Gradle plugin treats `debug` as a *debuggable
variant* (`ReactExtension.debuggableVariants` defaults to `["debug"]`).
Verified in the plugin source that ships with this project:

* `frontend/node_modules/@react-native/gradle-plugin/.../TaskConfiguration.kt`
  lines 49–80:
  ```kotlin
  val isDebuggableVariant = config.debuggableVariants.get().any { it.equals(variant.name, ignoreCase = true) }
  if (!isDebuggableVariant) {
      val bundleTask = tasks.register("createBundle${targetName}JsAndAssets", BundleHermesCTask::class.java) { ... }
      variant.sources.res?.addGeneratedSourceDirectory(bundleTask, BundleHermesCTask::resourcesDir)
      variant.sources.assets?.addGeneratedSourceDirectory(bundleTask, BundleHermesCTask::jsBundleDir)
  }
  ```
  → for `debug` **no bundle task is registered and no bundle is added to the
  APK assets**.
* `frontend/node_modules/@react-native/gradle-plugin/.../ReactExtension.kt`
  lines 88–95: `debuggableVariants` default is `["debug"]`.

The native side then asks for the bundle from the development server:

* `frontend/android/app/src/main/java/com/nexora/app/MainApplication.kt`
  ```kotlin
  override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG
  ```
  → `true` in a debug build, so `ReactNativeHost` builds the bundle URL
  `http://localhost:8081/index.bundle?platform=android&dev=true`.

Therefore the installed app did exactly what a debug build does: it asked a
Metro dev server that did not exist on the phone, producing

```
Unable to load script. Make sure you're either running Metro ... or that your
bundle 'index.android.bundle' is packaged correctly for release.
Could not connect to development server.
```

**This was not a device/network problem — the distributed artefact was simply
the wrong build type.** The VPN code, the package ID and the native WireGuard
integration were never involved in this failure.

### 1.2 Secondary cause — no release variant was ever built or shipped

* CI only ran `assembleDebug`, so `createBundleReleaseJsAndAssets` never ran
  and `assets/index.android.bundle` was never produced or verified.
* `frontend/android/app/build.gradle` had **no `signingConfig`** for the
  release build type, so `assembleRelease` would have produced
  `app-release-unsigned.apk` — not installable.

### 1.3 Contributing factor — CI could not detect the problem

Nothing in the pipeline asserted that a distributable APK contains a JS
bundle, so a "green" build could still ship an unusable app.

### 1.4 Things that were checked and found **correct** (no change needed)

| Item | Finding |
|---|---|
| Entry point | `frontend/index.js` registers `App` under `app.json` name `NexoraMobile`; `MainActivity.getMainComponentName()` returns `NexoraMobile` → consistent. |
| Metro config | `frontend/metro.config.js` uses `getDefaultConfig(__dirname)`; the Metro root is `frontend/` (where `package.json` lives) → correct. |
| Gradle plugin root | `react.root` default is `<rootProject>/..` = `frontend/`; now set explicitly to `file("../../")`. |
| Dev-server port | Plugin reads `reactNativeDevServerPort` (default 8081) → now pinned to `8081` in `gradle.properties` and exposed as `BuildConfig.REACT_NATIVE_DEV_SERVER_PORT`. |
| Cleartext / Metro over HTTP | `network_security_config.xml` already allowed cleartext to `localhost`, `127.0.0.1`, `10.0.2.2` → Metro via `adb reverse` was reachable. A debug-only override was added so a LAN dev host also works. |
| Hard-coded dev IPs | Only a *comment* in `frontend/src/lib/config.ts` mentions `10.0.2.2`; no developer IP is baked into the app. |
| App assets | `frontend/assets/` is empty and `src/assets/{fonts,icons,images}` contain no files; nothing imports them. There are therefore no image/font assets to package — the bundle plus the generated resources are the complete payload. |
| VPN architecture | Untouched: `NexoraVpnService`, `VpnModule`, the WireGuard tunnel dependency and the manifest service/permission entries are unchanged. |

---

## 2. Files changed

| File | Change |
|---|---|
| `frontend/android/app/build.gradle` | Explicit `react { root, entryFile, bundleAssetName, hermesCommand override }`; **release signing config** (secret-driven, test-keystore fallback) so `assembleRelease` yields a signed, installable APK; `versionCode 4` / `versionName "0.1.7"`. |
| `frontend/android/gradle.properties` | `reactNativeArchitectures=arm64-v8a` (unchanged from the previous fix), **`reactNativeDevServerPort=8081` added** so the debug dev-server port is consistent everywhere. |
| `frontend/android/app/src/debug/res/xml/network_security_config.xml` | **New**: debug-only cleartext policy so Metro is reachable over `http://localhost:8081` (via `adb reverse`) *or* `http://<lan-ip>:8081`. Release keeps the strict main policy (HTTPS only, cleartext only for localhost/127.0.0.1/10.0.2.2). |
| `frontend/android/app/nexora-test-release.keystore` | **New**: test-only signing key so CI can ship a *stable* signature (install/upgrade works). Public and must be replaced by a private key + GitHub secrets before real distribution. |
| `.gitignore` | Un-ignores exactly that test keystore, with a warning comment. |
| `.github/workflows/build-release-apk.yml` | Adds: release-signing-key preparation (secrets first), **clean build**, **debug APK build**, **release APK build**, a **hard verification step** (bundle present, no `localhost:8081` inside the bundle, signature valid), separate artifacts `NEXORA-debug-apk` / `NEXORA-release-apk`, and publishes the **release** APK as `NEXORA.apk`. |
| `frontend/README.md`, `README.md` | Debug (Metro + `adb reverse`) and release (standalone) workflows documented. |
| `ANDROID_BUNDLE_FIX_REPORT.md` | This report. |

Not changed: any TypeScript/React source, the VPN service, the WireGuard
dependency, the application ID, the manifest service/permission declarations,
and no Capacitor/WebView was introduced.

---

## 3. Debug development (Metro) — how it is supposed to work

The debug variant **intentionally** has no bundle: it loads JavaScript from
the Metro dev server. Working directory for every command below is the
`frontend/` folder (the one containing `package.json`).

```bash
# 0) one-time: install exactly the locked dependencies
cd frontend
npm ci --legacy-peer-deps

# 1) start Metro (dev server on port 8081, must run in frontend/)
npx react-native start --port 8081
#    -> "packager-status:running"

# 2) make the phone reach the dev server
adb reverse tcp:8081 tcp:8081      # USB device
#    (Wi-Fi device: run Metro with --host 0.0.0.0 and set the dev-server
#     host to the workstation LAN IP in the app's dev menu)

# 3) build + install the debug APK
cd android
gradle assembleDebug               # app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk

# 4) launch
adb shell am start -n com.nexora.app/.MainActivity
```

The debug build then requests exactly:

```
http://localhost:8081/index.bundle?platform=android&dev=true
```

which is served by the Metro instance started in `frontend/`.

Release builds must **not** be used for Metro development and debug builds
must **not** be distributed as an installable test app.

---

## 4. Release build (standalone, no Metro)

```bash
cd frontend
npm ci --legacy-peer-deps
cd android
gradle assembleRelease             # app/build/outputs/apk/release/app-release.apk
adb install -r app/build/outputs/apk/release/app-release.apk
```

`assembleRelease` automatically runs `createBundleReleaseJsAndAssets`, which

1. runs the React Native bundler with `--dev false` on `index.js`,
2. compiles the bundle to Hermes bytecode,
3. writes `assets/index.android.bundle` into the APK,
4. copies drawable/font resources into the APK (`res/`).

The result runs with **no Metro, no development machine and no internet
access to the development machine**.

Optional signing overrides (all optional; the bundled test key is used when
they are absent):

```bash
gradle assembleRelease \
  -PNEXORA_RELEASE_STORE_FILE=/path/to/keystore.jks \
  -PNEXORA_RELEASE_STORE_PASSWORD=... \
  -PNEXORA_RELEASE_KEY_ALIAS=... \
  -PNEXORA_RELEASE_KEY_PASSWORD=...
```

CI uses the same mechanism through the repository secrets
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD`.

---

## 5. Verification performed

*(all results below are measured, not assumed)*

### 5.1 Debug / Metro path (this environment)

| Check | Command | Result |
|---|---|---|
| Metro starts in `frontend/` | `npx react-native start --port 8081` | **PASS** — Metro v0.80.12 started, `curl http://localhost:8081/status` → `packager-status:running` |
| Exact dev-server URL serves the app bundle | `curl "http://localhost:8081/index.bundle?platform=android&dev=true"` | **PASS** — 6,938,038 bytes, starts with `var __BUNDLE_START_TIME__=...`, contains the `NexoraMobile` registration |

### 5.2 Release bundle

| Check | Command | Result |
|---|---|---|
| Production bundle generation | `npx react-native bundle --platform android --dev false --entry-file index.js --bundle-output ... --assets-dest ...` | see §5.5 |
| Bundle contains no dev-server URL | `grep -a "localhost:8081" <bundle>` | see §5.5 |
| Bundle packaged in the release APK | CI step "Verify release APK bundle" + inspection of the downloaded asset | see §5.5 |

### 5.3 Gradle / CI builds

| Check | Where | Result |
|---|---|---|
| Clean build | CI step "Clean Android build" (`gradle clean`) | see §5.5 |
| Debug APK build | CI step "Build debug APK (Metro development build)" | see §5.5 |
| Release APK build | CI step "Build release APK (bundled JavaScript, no Metro required)" | see §5.5 |
| Bundle + signature assertions | CI step "Verify release APK bundle" (fails the build on violation) | see §5.5 |

### 5.4 Physical device

**NOT performed.** No physical Android device and no `adb` are reachable from
this environment (phone-hosted Linux sandbox). The physical-device launch is
therefore **unverified**; the install/launch instructions in §3/§4 and the
release notes are provided so the operator can execute them.

### 5.5 Final measured results

**CI run `49102024994`** (commit `b90be4b`, x86-64 GitHub runner, `master`):
https://github.com/DonBabu-ux/Nexora/actions/runs/49102024994 — **conclusion: success**

| CI step | Result |
|---|---|
| Prepare release signing key | **success** — no `ANDROID_KEYSTORE_BASE64` secret configured, so the bundled test-only keystore was used (warning annotation emitted) |
| Clean Android build (`gradle clean`) | **success** |
| Build debug APK (Metro development build) | **success** |
| Build release APK (bundled JavaScript, no Metro required) | **success** — `createBundleReleaseJsAndAssets` ran and wrote `index.android.bundle`; `mergeReleaseAssets`, `validateSigningRelease`, `packageRelease` all succeeded |
| Verify release APK bundle | **success** — `assets/index.android.bundle` present; **no** `localhost:8081` inside the bundle; `apksigner verify` passed; debug APK confirmed to have no bundle |
| Upload artifacts | **success** — `NEXORA-debug-apk`, `NEXORA-release-apk` |
| Publish APK to GitHub Release | **success** — asset `NEXORA.apk` on `releases/tag/latest` |

**Published artefact, downloaded and inspected independently:**

| Property | Measured value |
|---|---|
| Release asset | `NEXORA.apk`, 24,945,550 bytes (24.9 MB) |
| JS bundle | `assets/index.android.bundle` — **present**, 1,121,444 bytes (Hermes bytecode) |
| Dev-server URL inside bundle | **absent** (`localhost:8081` → `False`) |
| ABIs | `arm64-v8a` only |
| ZIP integrity | **OK** (`testzip()` → `None`) |
| Signature | v2/v3 signing block present; `apksigner verify` passed in CI |

**Failure encountered and fixed during verification:** the first release build
failed at `:app:lintVitalRelease` (release builds run lint, debug builds do
not). Lint flagged the three `<domain>` entries of the pre-existing
`network_security_config.xml` as missing `includeSubdomains`. Fixed in commit
`b90be4b` (`includeSubdomains="false"`); the next run built, verified and
published successfully.

**Local (this environment) measured results:**

| Check | Result |
|---|---|
| Metro dev server | **PASS** — `npx react-native start --port 8081` in `frontend/`; `/status` → `packager-status:running` |
| Dev bundle over the exact app URL | **PASS** — `http://localhost:8081/index.bundle?platform=android&dev=true` → 6,938,038 bytes, contains the `NexoraMobile` registration |
| Production bundle generation | **PASS** — `npx react-native bundle --platform android --dev false --entry-file index.js` → 1,198,254 bytes, `__DEV__=false`, **0** occurrences of `localhost:8081`, 6 drawable assets copied (react-navigation back icons) |
| Gradle configuration after the signing changes | **PASS** — `:app:properties` → BUILD SUCCESSFUL (an earlier iteration failed with `Could not get unknown property 'releaseStoreFileValue'`; script-local variables are not visible inside script methods, so the values are now exposed as `ext` properties) |
| Local release APK packaging | **not performed** — this host is arm64 and Google ships x86-64 AAPT2/Hermes binaries; the local build uses qemu wrappers for AAPT2/Hermes and the full APK packaging is validated by the x86-64 CI runner instead |

---

## 6. Remaining blockers / notes

1. **Test signing key is public.** `frontend/android/app/nexora-test-release.keystore`
   is committed so CI can ship a stable signature unattended. Anyone with the
   key can produce an "update" for this package. **Replace it with a private
   key and the `ANDROID_KEYSTORE_*` secrets before any real distribution.**
2. **Existing installs must be removed once.** The previously published APK was
   signed with a throw-away CI debug key, so the new release APK cannot
   upgrade it in place: `adb uninstall com.nexora.app` then install.
3. **Control-plane URL is still a placeholder** (`frontend/src/lib/config.ts`
   → `https://nexora-control-plane.onrender.com`). The app now *launches*
   standalone, but "connect" still needs a deployed control plane. This is
   independent of the bundling defect.
4. **No physical-device validation** in this environment (§5.4).
5. The debug APK is still published as the Actions artifact `NEXORA-debug-apk`
   for developers; the **release page now carries the standalone release APK**.
