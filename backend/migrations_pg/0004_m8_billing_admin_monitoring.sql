-- M8: Billing, admin, monitoring, security hardening (Postgres/Supabase).
-- No browsing/DNS/destination history. No secrets stored in plaintext.

ALTER TABLE vpn_users
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS billing_status TEXT NOT NULL DEFAULT 'none';

CREATE TABLE IF NOT EXISTS billing_customers (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'paystack',
  provider_customer_code VARCHAR(128),
  email VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, provider),
  UNIQUE (provider, provider_customer_code)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  plan_code VARCHAR(32) NOT NULL,
  provider TEXT NOT NULL DEFAULT 'paystack',
  provider_subscription_code VARCHAR(128),
  provider_email_token VARCHAR(128),
  status TEXT NOT NULL DEFAULT 'pending',
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_code ON subscriptions(provider, provider_subscription_code);

CREATE TABLE IF NOT EXISTS payments (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  subscription_id CHAR(26) REFERENCES subscriptions(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'paystack',
  provider_reference VARCHAR(128) NOT NULL,
  provider_transaction_id VARCHAR(128),
  amount_kobo INT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'KES',
  status TEXT NOT NULL DEFAULT 'initialized',
  channel VARCHAR(32),
  paid_at TIMESTAMPTZ,
  raw_event_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_reference)
);
CREATE INDEX IF NOT EXISTS idx_payments_user_created ON payments(user_id, created_at);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id CHAR(26) PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'paystack',
  event_id VARCHAR(191) NOT NULL,
  event_type VARCHAR(128) NOT NULL,
  reference VARCHAR(128),
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  payload_json JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  process_status TEXT NOT NULL DEFAULT 'received',
  error_message VARCHAR(512),
  UNIQUE (provider, event_id)
);
CREATE INDEX IF NOT EXISTS idx_webhook_reference ON payment_webhook_events(provider, reference);

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(26) PRIMARY KEY,
  actor_user_id CHAR(26),
  actor_role VARCHAR(32),
  action VARCHAR(128) NOT NULL,
  target_type VARCHAR(64),
  target_id VARCHAR(64),
  details_json JSONB,
  ip VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_action_time ON audit_logs(action, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor_time ON audit_logs(actor_user_id, created_at);

CREATE TABLE IF NOT EXISTS app_settings (
  key VARCHAR(128) PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_by CHAR(26),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed plans (amounts in minor units)
INSERT INTO vpn_plans (id, code, name, price_cents, currency, device_limit, active)
VALUES
  ('01J000000000000000000000P1', 'ESSENTIAL', 'Essential', 0, 'KES', 1, TRUE),
  ('01J000000000000000000000P2', 'PLUS', 'Plus', 90000, 'KES', 3, TRUE),
  ('01J000000000000000000000P3', 'PREMIUM', 'Premium', 150000, 'KES', 6, TRUE)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  price_cents = EXCLUDED.price_cents,
  currency = EXCLUDED.currency,
  device_limit = EXCLUDED.device_limit,
  active = EXCLUDED.active;
