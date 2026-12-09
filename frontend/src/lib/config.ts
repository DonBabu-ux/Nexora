// Configure for your deployed control plane. For local Android emulator use http://10.0.2.2:3000
export const CONFIG = {
  API_BASE_URL: 'https://nexora-control-plane.onrender.com',
  PAYSTACK_CALLBACK_URL: 'https://sparklewebapp.vercel.app/payment/callback',
} as const;
