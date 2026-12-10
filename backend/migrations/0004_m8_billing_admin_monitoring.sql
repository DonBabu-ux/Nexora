-- M8: Billing, admin, monitoring, security hardening (control plane only).
-- No browsing/DNS/destination history. No secrets stored in plaintext.

ALTER TABLE vpn_users
  ADD COLUMN role ENUM('user','support','operator','admin') NOT NULL DEFAULT 'user' AFTER plan_tier;
ALTER TABLE vpn_users
  ADD COLUMN plan_expires_at TIMESTAMP NULL AFTER role;
ALTER TABLE vpn_users
  ADD COLUMN billing_status ENUM('none','pending','active','past_due','canceled') NOT NULL DEFAULT 'none' AFTER plan_expires_at;

CREATE TABLE IF NOT EXISTS billing_customers (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  provider ENUM('paystack') NOT NULL DEFAULT 'paystack',
  provider_customer_code VARCHAR(128) NULL,
  email VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_billing_customer_user_provider (user_id, provider),
  UNIQUE KEY uq_billing_customer_code (provider, provider_customer_code),
  CONSTRAINT fk_billing_customers_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS subscriptions (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  plan_code VARCHAR(32) NOT NULL,
  provider ENUM('paystack') NOT NULL DEFAULT 'paystack',
  provider_subscription_code VARCHAR(128) NULL,
  provider_email_token VARCHAR(128) NULL,
  status ENUM('inactive','pending','active','past_due','canceled','expired') NOT NULL DEFAULT 'pending',
  current_period_start TIMESTAMP NULL,
  current_period_end TIMESTAMP NULL,
  cancel_at_period_end TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_subscriptions_user_status (user_id, status),
  KEY idx_subscriptions_provider_code (provider, provider_subscription_code),
  CONSTRAINT fk_subscriptions_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payments (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  subscription_id CHAR(26) NULL,
  provider ENUM('paystack') NOT NULL DEFAULT 'paystack',
  provider_reference VARCHAR(128) NOT NULL,
  provider_transaction_id VARCHAR(128) NULL,
  amount_kobo INT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'KES',
  status ENUM('initialized','pending','success','failed','abandoned','refunded') NOT NULL DEFAULT 'initialized',
  channel VARCHAR(32) NULL,
  paid_at TIMESTAMP NULL,
  raw_event_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payments_provider_reference (provider, provider_reference),
  KEY idx_payments_user_created (user_id, created_at),
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id CHAR(26) NOT NULL PRIMARY KEY,
  provider ENUM('paystack') NOT NULL DEFAULT 'paystack',
  event_id VARCHAR(191) NOT NULL,
  event_type VARCHAR(128) NOT NULL,
  reference VARCHAR(128) NULL,
  signature_valid TINYINT(1) NOT NULL DEFAULT 0,
  payload_json JSON NOT NULL,
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TIMESTAMP NULL,
  process_status ENUM('received','processed','ignored','failed') NOT NULL DEFAULT 'received',
  error_message VARCHAR(512) NULL,
  UNIQUE KEY uq_webhook_provider_event (provider, event_id),
  KEY idx_webhook_reference (provider, reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(26) NOT NULL PRIMARY KEY,
  actor_user_id CHAR(26) NULL,
  actor_role VARCHAR(32) NULL,
  action VARCHAR(128) NOT NULL,
  target_type VARCHAR(64) NULL,
  target_id VARCHAR(64) NULL,
  details_json JSON NULL,
  ip VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_action_time (action, created_at),
  KEY idx_audit_actor_time (actor_user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS app_settings (
  `key` VARCHAR(128) NOT NULL PRIMARY KEY,
  `value_json` JSON NOT NULL,
  updated_by CHAR(26) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed plans (amounts in minor units; adjust in admin/payments config as needed).
INSERT INTO vpn_plans (id, code, name, price_cents, currency, device_limit, active)
VALUES
  ('01J000000000000000000000P1', 'ESSENTIAL', 'Essential', 0, 'KES', 1, 1),
  ('01J000000000000000000000P2', 'PLUS', 'Plus', 90000, 'KES', 3, 1),
  ('01J000000000000000000000P3', 'PREMIUM', 'Premium', 150000, 'KES', 6, 1)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  price_cents = VALUES(price_cents),
  currency = VALUES(currency),
  device_limit = VALUES(device_limit),
  active = VALUES(active);
