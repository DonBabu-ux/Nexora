// API base URL resolution.
//
// Default: the deployed control plane.
// Development overrides (injected at bundle time, never hard-coded per device):
//   - Android emulator:  http://10.0.2.2:3000   (host loopback alias)
//   - Physical phone:    http://<laptop-LAN-IP>:3000  (same Wi-Fi; "localhost"
//                        on the phone is the phone itself and will NOT work)
// Inject via Metro/bundler global, e.g. in index.js before registering:
//   global.__KENYA_KONNECT_API_BASE_URL__ = 'http://10.0.2.2:3000';
// Release builds must use an HTTPS URL.
declare const __KENYA_KONNECT_API_BASE_URL__: string | undefined;

const injected =
  typeof __KENYA_KONNECT_API_BASE_URL__ !== 'undefined' && __KENYA_KONNECT_API_BASE_URL__
    ? __KENYA_KONNECT_API_BASE_URL__
    : (globalThis as any).__KENYA_KONNECT_API_BASE_URL__;

export const CONFIG = {
  API_BASE_URL: String(injected || 'https://nexora-control-plane.onrender.com').replace(/\/+$/, ''),
  PAYSTACK_CALLBACK_URL: 'https://sparklewebapp.vercel.app/payment/callback',
} as const;
