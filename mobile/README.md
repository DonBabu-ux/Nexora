# NEXORA Mobile (React Native)

React Native Android app for NEXORA.

## Configure
Edit `src/lib/config.js`:
- `API_BASE_URL` = your deployed control-plane URL
- `PAYSTACK_CALLBACK_URL` = your callback URL

## Local dev
```bash
npm install
npm start
npm run android
```

## Build APK (CI)
Push to `main`/`master`; GitHub Actions builds `NEXORA-debug-apk` artifact.

## Notes
- VPN uses Android `VpnService` / WireGuard tunnel integration. The app does not show fake "connected" states.
- Control plane is separate from VPN data plane.
