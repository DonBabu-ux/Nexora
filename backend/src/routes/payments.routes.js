import { Router } from 'express';
import { asyncHandler } from '../middleware/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { parseBody } from '../utils/validate.js';
import { initializePaymentSchema, createCheckout, confirmPaymentByReference, handlePaystackWebhook, listMyPayments } from '../services/payments.service.js';
import { payments } from '../config/payments.js';

const router = Router();

// Public config for client apps (never expose secrets)
router.get('/payments/config', (_req, res) => {
  res.json({
    provider: 'paystack',
    publicKey: payments.paystack.publicKey || null,
    currency: payments.paystack.currency || 'KES',
    configured: Boolean(payments.paystack.publicKey),
  });
});

// Authenticated: initialize a checkout (returns Paystack authorization URL)
router.post('/payments/initialize', requireAuth, asyncHandler(async (req, res) => {
  const body = parseBody(initializePaymentSchema, req);
  const result = await createCheckout({
    userId: req.auth.userId,
    planCode: body.planCode,
    callbackUrl: body.callbackUrl,
    ip: req.ip,
  });
  res.status(201).json(result);
}));

// Authenticated: verify a payment reference (client calls after redirect). Webhook is source of truth; this is a safe convenience.
router.get('/payments/verify/:reference', requireAuth, asyncHandler(async (req, res) => {
  const result = await confirmPaymentByReference({
    reference: req.params.reference,
    actorUserId: req.auth.userId,
    actorRole: req.auth.role || null,
    ip: req.ip,
    source: 'client-verify',
  });
  res.json(result);
}));

// Authenticated: my payment history
router.get('/payments/history', requireAuth, asyncHandler(async (req, res) => {
  const items = await listMyPayments(req.auth.userId, req.query.limit);
  res.json({ items });
}));

// Paystack webhook (NO auth; signature-verified). Raw body is captured in index.js for this path.
router.post('/payments/webhook/paystack', asyncHandler(async (req, res) => {
  const signature = req.headers['x-paystack-signature'];
  const rawBody = req.rawBody || JSON.stringify(req.body || {});
  const result = await handlePaystackWebhook({ rawBody, signature, ip: req.ip });
  res.status(200).json({ received: true, ...result });
}));

// JSON callback endpoint (no HTML). Paystack can redirect here; mobile app can poll /verify.
router.get('/payments/callback', asyncHandler(async (req, res) => {
  const reference = String(req.query.reference || req.query.trxref || '').trim();
  if (!reference) return res.status(400).json({ ok: false, error: 'Missing reference' });
  // Do not activate without verification; this endpoint only reports verified status.
  const status = await confirmPaymentByReference({ reference, source: 'callback' }).catch((e) => ({ ok: false, error: e.message }));
  res.json({ ok: true, reference, status });
}));

export default router;
