import crypto from 'crypto';
import { payments } from '../../config/payments.js';
import { fetchJson } from '../../utils/http.js';

export function verifyPaystackSignature(rawBody, signature) {
  if (!payments.paystack.webhookSecret || !signature || !rawBody) return false;
  const computed = crypto
    .createHmac('sha512', payments.paystack.webhookSecret)
    .update(rawBody)
    .digest('hex');
  try {
    const a = Buffer.from(computed);
    const b = Buffer.from(String(signature));
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function paystackInitialize({ email, amountMinor, currency, reference, callbackUrl, metadata }) {
  return fetchJson(`${payments.paystack.baseUrl}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${payments.paystack.secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      amount: amountMinor,
      currency,
      reference,
      callback_url: callbackUrl,
      metadata,
    }),
  });
}

export async function paystackVerify(reference) {
  return fetchJson(`${payments.paystack.baseUrl}/transaction/verify/${encodeURIComponent(reference)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${payments.paystack.secretKey}`,
    },
  });
}
