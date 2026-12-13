# NEXORA Frontend (React Native + TypeScript)

React Native Android app (TypeScript) for NEXORA.

## Configure
Edit `src/lib/config.ts`:
- `API_BASE_URL` = your deployed control-plane URL
- `PAYSTACK_CALLBACK_URL` = your callback URL

## Local dev
```bash
npm install
npm start
npm run android
```

## Build APK (CI)
Push to `main`/`master`; the single workflow `.github/workflows/build-release-apk.yml` builds the debug APK, uploads the `NEXORA-debug-apk` artifact, and updates the rolling GitHub Release page (`releases/tag/latest`, asset `NEXORA-debug.apk`).

Local build (requires the Android SDK, JDK 17 and NDK 26.1.10909125):
```bash
npm ci --legacy-peer-deps
cd android && gradle assembleDebug     # APK: app/build/outputs/apk/debug/app-debug.apk
```
Override the packaged ABI with `-PreactNativeArchitectures=x86_64` for an emulator build (default: `arm64-v8a`).

## Notes
- VPN uses Android `VpnService` / WireGuard tunnel integration. The app does not show fake "connected" states.
- Control plane is separate from VPN data plane.
