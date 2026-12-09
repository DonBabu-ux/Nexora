import { z } from 'zod';
import { getPool } from '../config/db.js';
import { newId } from '../utils/ids.js';
import { payments, assertPaymentsConfig } from '../config/payments.js';
import { paystackInitialize, paystackVerify, verifyPaystackSignature } from './paystack.service.js';
import { auditLog } from '../utils/audit.js';

export const initializePaymentSchema = z.object({
  planCode: z.string().min(2).max(32),
  // Optional: allow client to pass a callback; server will only allow same-origin/known-safe URLs.
  callbackUrl: z.string().url().optional(),
});

function planToMinorUnits(priceCents) {
  // In this codebase price_cents is used as "minor units" (kobo/cents). Keep naming stable for DB compat.
  return Number(priceCents);
}

function safeCallbackUrl(requested) {
  const allowed = (payments.paystack.callbackUrl || '').trim();
  if (!requested) return allowed || undefined;
  if (allowed && requested === allowed) return requested;
  // allow same prefix as configured callback to support query params on client callback
  if (allowed && requested.startsWith(allowed)) return requested;
  return allowed || undefined;
}

async function getUser(pool, userId) {
  const [rows] = await pool.query('SELECT id, email, role, plan_tier, status FROM vpn_users WHERE id = ? LIMIT 1', [userId]);
  return rows[0] || null;
}

async function getPlan(pool, planCode) {
  const [rows] = await pool.query(
    'SELECT id, code, name, price_cents, currency, device_limit, active FROM vpn_plans WHERE code = ? LIMIT 1',
    [planCode]
  );
  return rows[0] || null;
}

async function upsertBillingCustomer(conn, { userId, email }) {
  const [rows] = await conn.query('SELECT id FROM billing_customers WHERE user_id = ? AND provider = ? LIMIT 1', [userId, 'paystack']);
  if (rows[0]) return rows[0].id;
  const id = newId();
  await conn.query(
    'INSERT INTO billing_customers (id, user_id, provider, email) VALUES (?, ?, ?, ?)',
    [id, userId, 'paystack', email]
  );
  return id;
}

export async function createCheckout({ userId, planCode, callbackUrl, ip }) {
  const cfg = assertPaymentsConfig();
  if (!cfg.ok) {
    const err = new Error(`Payments not configured: ${cfg.missing.join(', ')}`);
    err.status = 503; err.code = 'PAYMENTS_NOT_CONFIGURED';
    throw err;
  }

  const pool = getPool();
  const user = await getUser(pool, userId);
  if (!user || user.status !== 'active') { const e = new Error('User not active'); e.status = 403; e.code = 'USER_NOT_ACTIVE'; throw e; }
  const plan = await getPlan(pool, planCode);
  if (!plan || !plan.active) { const e = new Error('Plan not available'); e.status = 404; e.code = 'PLAN_NOT_FOUND'; throw e; }
  if (Number(plan.price_cents) <= 0) { const e = new Error('Free plan does not require checkout'); e.status = 400; e.code = 'PLAN_FREE'; throw e; }

  const reference = `nxr_${newId().toLowerCase()}`;
  const amountMinor = planToMinorUnits(plan.price_cents);
  const currency = plan.currency || payments.paystack.currency || 'KES';
  const cb = safeCallbackUrl(callbackUrl);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await upsertBillingCustomer(conn, { userId, email: user.email });
    const subId = newId();
    await conn.query(
      `INSERT INTO subscriptions (id, user_id, plan_code, provider, status)
       VALUES (?, ?, ?, 'paystack', 'pending')`,
      [subId, userId, plan.code]
    );
    const payId = newId();
    await conn.query(
      `INSERT INTO payments (id, user_id, subscription_id, provider, provider_reference, amount_kobo, currency, status)
       VALUES (?, ?, ?, 'paystack', ?, ?, ?, 'initialized')`,
      [payId, userId, subId, reference, amountMinor, currency]
    );
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }

  let init;
  try {
    init = await paystackInitialize({
      email: user.email,
      amountMinor,
      currency,
      reference,
      callbackUrl: cb,
      metadata: { userId, planCode: plan.code, product: 'NEXORA' },
    });
  } catch (e) {
    await pool.query(`UPDATE payments SET status = 'failed' WHERE provider='paystack' AND provider_reference = ?`, [reference]);
    await pool.query(`UPDATE subscriptions SET status = 'inactive' WHERE user_id = ? AND plan_code = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`, [userId, plan.code]);
    throw e;
  }

  await auditLog({ actorUserId: userId, actorRole: user.role, action: 'billing.checkout_initialized', targetType: 'payment_reference', targetId: reference, details: { planCode: plan.code, amountMinor, currency }, ip });
  return {
    reference,
    authorizationUrl: init?.data?.authorization_url || null,
    accessCode: init?.data?.access_code || null,
    amount: amountMinor,
    currency,
    plan: { code: plan.code, name: plan.name },
  };
}

// Idempotent payment confirmation: verifies with Paystack, then activates entitlement.
export async function confirmPaymentByReference({ reference, actorUserId = null, actorRole = null, ip = null, source = 'verify' }) {
  const cfg = assertPaymentsConfig();
  if (!cfg.ok) { const err = new Error('Payments not configured'); err.status = 503; err.code = 'PAYMENTS_NOT_CONFIGURED'; throw err; }
  const pool = getPool();
  const [pRows] = await pool.query('SELECT * FROM payments WHERE provider = ? AND provider_reference = ? LIMIT 1', ['paystack', reference]);
  const payment = pRows[0];
  if (!payment) { const e = new Error('Payment not found'); e.status = 404; e.code = 'PAYMENT_NOT_FOUND'; throw e; }

  // If already successful, return current state (idempotent).
  if (payment.status === 'success') {
    const [uRows] = await pool.query('SELECT id, plan_tier, billing_status, plan_expires_at FROM vpn_users WHERE id = ? LIMIT 1', [payment.user_id]);
    return { ok: true, alreadyProcessed: true, reference, user: uRows[0] || null };
  }

  const verify = await paystackVerify(reference);
  const data = verify?.data;
  const success = verify?.status === true && data?.status === 'success';
  const amountMinor = Number(data?.amount || 0);
  const currency = data?.currency || payment.currency;
  const paidAt = data?.paid_at ? new Date(data.paid_at) : null;
  const transactionId = data?.id ? String(data.id) : null;
  const channel = data?.channel || null;

  // Safety: amount/currency must match what we initialized.
  if (success && (amountMinor !== Number(payment.amount_kobo) || currency !== payment.currency)) {
    await pool.query(`UPDATE payments SET status='failed', raw_event_json=? WHERE id=?`, [JSON.stringify({ reason: 'amount_or_currency_mismatch', verify }), payment.id]);
    const err = new Error('Payment verification mismatch'); err.status = 400; err.code = 'PAYMENT_MISMATCH'; throw err;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Lock payment row for idempotent activation
    const [lockedRows] = await conn.query('SELECT * FROM payments WHERE id = ? FOR UPDATE', [payment.id]);
    const p = lockedRows[0];
    if (p.status === 'success') { await conn.rollback(); return { ok: true, alreadyProcessed: true, reference }; }

    if (!success) {
      await conn.query(
        `UPDATE payments SET status='failed', provider_transaction_id=?, channel=?, raw_event_json=? WHERE id=?`,
        [transactionId, channel, JSON.stringify(verify), p.id]
      );
      if (p.subscription_id) await conn.query(`UPDATE subscriptions SET status='inactive' WHERE id=? AND status='pending'`, [p.subscription_id]);
      await conn.commit();
      return { ok: false, reference, status: data?.status || 'failed' };
    }

    await conn.query(
      `UPDATE payments SET status='success', provider_transaction_id=?, channel=?, paid_at=?, raw_event_json=? WHERE id=?`,
      [transactionId, channel, paidAt, JSON.stringify(verify), p.id]
    );

    // Determine plan from subscription
    let planCode = null;
    let planRow = null;
    if (p.subscription_id) {
      const [sRows] = await conn.query('SELECT * FROM subscriptions WHERE id = ? LIMIT 1', [p.subscription_id]);
      const sub = sRows[0];
      planCode = sub?.plan_code || null;
      if (sub) {
        const now = new Date();
        const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        await conn.query(
          `UPDATE subscriptions SET status='active', current_period_start=?, current_period_end=?, updated_at=NOW() WHERE id=?`,
          [now, periodEnd, sub.id]
        );
      }
    }
    if (!planCode) {
      // fallback: infer by amount match (best-effort)
      const [pl] = await conn.query('SELECT code FROM vpn_plans WHERE price_cents = ? AND active = 1 LIMIT 1', [amountMinor]);
      planCode = pl[0]?.code || null;
    }
    if (planCode) {
      const [pr] = await conn.query('SELECT code, device_limit FROM vpn_plans WHERE code = ? LIMIT 1', [planCode]);
      planRow = pr[0] || null;
      const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await conn.query(
        `UPDATE vpn_users SET plan_tier=?, billing_status='active', plan_expires_at=?, updated_at=NOW() WHERE id=?`,
        [planCode, periodEnd, p.user_id]
      );
    } else {
      await conn.query(`UPDATE vpn_users SET billing_status='active', updated_at=NOW() WHERE id=?`, [p.user_id]);
    }

    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }

  await auditLog({ actorUserId: actorUserId || payment.user_id, actorRole, action: 'billing.payment_confirmed', targetType: 'payment_reference', targetId: reference, details: { source }, ip });
  const [uRows] = await pool.query('SELECT id, email, plan_tier, billing_status, plan_expires_at FROM vpn_users WHERE id = ? LIMIT 1', [payment.user_id]);
  return { ok: true, alreadyProcessed: false, reference, user: uRows[0] || null };
}

export async function handlePaystackWebhook({ rawBody, signature, ip }) {
  const valid = verifyPaystackSignature(rawBody, signature);
  let payload;
  try { payload = JSON.parse(rawBody || '{}'); } catch { payload = {}; }
  const eventType = String(payload?.event || 'unknown');
  const eventId = String(payload?.id || payload?.data?.id || `${eventType}:${payload?.data?.reference || 'no-ref'}:${Date.now()}`);
  const reference = payload?.data?.reference ? String(payload.data.reference) : null;

  const pool = getPool();
  // Store event (idempotent by provider+event_id). Even invalid signatures are recorded for forensics.
  try {
    await pool.query(
      `INSERT INTO payment_webhook_events (id, provider, event_id, event_type, reference, signature_valid, payload_json, process_status)
       VALUES (?, 'paystack', ?, ?, ?, ?, ?, 'received')`,
      [newId(), eventId, eventType, reference, valid ? 1 : 0, JSON.stringify(payload)]
    );
  } catch (e) {
    // Duplicate event: idempotent no-op
    if ((e && ((e.code === 'ER_DUP_ENTRY' || e.code === '23505') || e.code === '23505'))) {
      return { ok: true, duplicate: true, ignored: !valid };
    }
    throw e;
  }

  if (!valid) {
    await pool.query(
      `UPDATE payment_webhook_events SET process_status='ignored', error_message='invalid signature', processed_at=NOW() WHERE provider='paystack' AND event_id=?`,
      [eventId]
    );
    await auditLog({ action: 'billing.webhook_invalid_signature', targetType: 'paystack_event', targetId: eventId, details: { eventType, reference }, ip });
    const err = new Error('Invalid webhook signature'); err.status = 401; err.code = 'INVALID_WEBHOOK_SIGNATURE';
    throw err;
  }

  try {
    if (eventType === 'charge.success' && reference) {
      await confirmPaymentByReference({ reference, source: 'webhook', ip });
      await pool.query(`UPDATE payment_webhook_events SET process_status='processed', processed_at=NOW() WHERE provider='paystack' AND event_id=?`, [eventId]);
      return { ok: true, processed: true };
    }
    // Other events acknowledged but not acted on in this minimal implementation.
    await pool.query(`UPDATE payment_webhook_events SET process_status='ignored', processed_at=NOW() WHERE provider='paystack' AND event_id=?`, [eventId]);
    return { ok: true, processed: false, ignored: true };
  } catch (e) {
    await pool.query(
      `UPDATE payment_webhook_events SET process_status='failed', error_message=?, processed_at=NOW() WHERE provider='paystack' AND event_id=?`,
      [String(e.message || e).slice(0, 500), eventId]
    );
    throw e;
  }
}

export async function listMyPayments(userId, limit = 50) {
  const pool = getPool();
  const lim = Math.max(1, Math.min(200, Number(limit) || 50));
  const [rows] = await pool.query(
    `SELECT id, provider, provider_reference, amount_kobo, currency, status, channel, paid_at, created_at
     FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT ${lim}`,
    [userId]
  );
  return rows.map((r) => ({
    id: r.id, provider: r.provider, reference: r.provider_reference, amount: r.amount_kobo,
    currency: r.currency, status: r.status, channel: r.channel, paidAt: r.paid_at, createdAt: r.created_at,
  }));
}

export async function getMySubscription(userId) {
  const pool = getPool();
  const [uRows] = await pool.query('SELECT id, email, plan_tier, billing_status, plan_expires_at, role FROM vpn_users WHERE id = ? LIMIT 1', [userId]);
  const user = uRows[0];
  if (!user) return null;
  const [sRows] = await pool.query(
    `SELECT id, plan_code, provider, status, current_period_start, current_period_end, cancel_at_period_end, created_at
     FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  const sub = sRows[0] || null;
  const [pRows] = await pool.query(
    `SELECT code, name, price_cents, currency, device_limit FROM vpn_plans WHERE code = ? LIMIT 1`,
    [user.plan_tier || 'ESSENTIAL']
  );
  const plan = pRows[0] || null;
  return {
    user: { id: user.id, email: user.email, role: user.role, planTier: user.plan_tier, billingStatus: user.billing_status, planExpiresAt: user.plan_expires_at },
    plan: plan ? { code: plan.code, name: plan.name, priceMinor: plan.price_cents, currency: plan.currency, deviceLimit: plan.device_limit } : null,
    subscription: sub ? {
      id: sub.id, planCode: sub.plan_code, provider: sub.provider, status: sub.status,
      currentPeriodStart: sub.current_period_start, currentPeriodEnd: sub.current_period_end,
      cancelAtPeriodEnd: !!sub.cancel_at_period_end, createdAt: sub.created_at,
    } : null,
  };
}
