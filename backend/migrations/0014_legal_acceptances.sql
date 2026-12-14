-- Kenya Konnect legal acceptance/acknowledgement records (append-only) + password reset tokens.
-- Additive. No existing data modified.

CREATE TABLE IF NOT EXISTS legal_document_acceptances (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  document_key VARCHAR(64) NOT NULL,         -- e.g. terms, privacy, acceptable_use, security_notice
  document_version VARCHAR(32) NOT NULL,     -- e.g. v1.0
  action VARCHAR(32) NOT NULL,               -- accepted | acknowledged
  accepted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  app_version VARCHAR(32) NULL,
  locale VARCHAR(16) NULL,
  source VARCHAR(32) NOT NULL DEFAULT 'mobile_app',
  metadata_json JSON NULL,
  CONSTRAINT fk_legal_accept_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  INDEX idx_legal_accept_user (user_id, document_key, accepted_at),
  INDEX idx_legal_accept_doc (document_key, document_version)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prt_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_prt_hash (token_hash),
  INDEX idx_prt_user (user_id, expires_at)
) ENGINE=InnoDB;
