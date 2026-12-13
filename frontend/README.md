# Kenya Konnect Frontend (React Native + TypeScript)

React Native Android app (TypeScript) for Kenya Konnect.

## Configure
Edit `src/lib/config.ts`:
- `API_BASE_URL` = your deployed control-plane URL
- `PAYSTACK_CALLBACK_URL` = your callback URL

## Local dev (debug build + Metro)

All commands run from the `frontend/` directory (the one with `package.json`).

```bash
npm ci --legacy-peer-deps

# 1) Metro dev server on port 8081
npx react-native start --port 8081
#    verify: curl http://localhost:8081/status  ->  packager-status:running

# 2) let the physical device reach the dev server
adb reverse tcp:8081 tcp:8081

# 3) build + install the debug APK
cd android
gradle assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.nexora.app/.MainActivity
```

The debug build has **no JavaScript bundle** by design: it requests
`http://localhost:8081/index.bundle?platform=android&dev=true` from Metro.
The dev-server port comes from `reactNativeDevServerPort` in
`android/gradle.properties` (8081) and is exposed to the app as
`BuildConfig.REACT_NATIVE_DEV_SERVER_PORT`.

## Release build (standalone, no Metro)

```bash
npm ci --legacy-peer-deps
cd android
gradle assembleRelease
# APK: app/build/outputs/apk/release/app-release.apk
```

`assembleRelease` runs `createBundleReleaseJsAndAssets`, which bundles
`index.js` with `--dev false`, compiles it to Hermes bytecode and packages it
as `assets/index.android.bundle` (plus drawable resources). The resulting app
starts **without Metro, without a development machine and without internet
access to it**.

Override the packaged ABI with `-PreactNativeArchitectures=x86_64` for an
emulator build (default: `arm64-v8a`).

### Signing

The release build is signed with a private key when these Gradle properties /
environment variables are provided:

| Property | CI secret |
|---|---|
| `NEXORA_RELEASE_STORE_FILE` | `ANDROID_KEYSTORE_BASE64` (decoded by CI into the keystore file) |
| `NEXORA_RELEASE_STORE_PASSWORD` | `ANDROID_KEYSTORE_PASSWORD` |
| `NEXORA_RELEASE_KEY_ALIAS` | `ANDROID_KEY_ALIAS` |
| `NEXORA_RELEASE_KEY_PASSWORD` | `ANDROID_KEY_PASSWORD` |

Without them the build falls back to the bundled **test-only** keystore
`android/app/nexora-test-release.keystore` (committed so CI can ship a stable
signature; it is public and must be replaced before real distribution).

## Notes
- VPN uses Android `VpnService` / WireGuard tunnel integration. The app does not show fake "connected" states.
- Control plane is separate from VPN data plane.
- See `../ANDROID_BUNDLE_FIX_REPORT.md` for the bundling root cause analysis and the verification evidence.
