import { env } from './env.js';

export const payments = {
  paystack: {
    secretKey: process.env.PAYSTACK_SECRET_KEY || '',
    publicKey: process.env.PAYSTACK_PUBLIC_KEY || '',
    webhookSecret: process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || '',
    currency: process.env.PAYSTACK_CURRENCY || 'KES',
    baseUrl: process.env.PAYSTACK_BASE_URL || 'https://api.paystack.co',
    callbackUrl: process.env.PAYSTACK_CALLBACK_URL || '',
  },
  appBaseUrl: process.env.NEXORA_PUBLIC_BASE_URL || 'http://127.0.0.1:3000',
};

export function assertPaymentsConfig() {
  const missing = [];
  if (!payments.paystack.secretKey) missing.push('PAYSTACK_SECRET_KEY');
  if (!payments.paystack.publicKey) missing.push('PAYSTACK_PUBLIC_KEY');
  if (!payments.paystack.webhookSecret) missing.push('PAYSTACK_WEBHOOK_SECRET');
  return { ok: missing.length === 0, missing };
}
