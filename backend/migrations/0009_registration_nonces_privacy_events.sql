-- M-final: DB-backed device registration nonces (multi-instance safe,
-- replaces the in-memory nonce map) and the privacy_events table that
-- security diagnostics already writes to (was missing).

CREATE TABLE IF NOT EXISTS registration_nonces (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  nonce_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_registration_nonces_user_hash (user_id, nonce_hash),
  KEY idx_registration_nonces_expires (expires_at),
  CONSTRAINT fk_registration_nonces_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS privacy_events (
  id CHAR(26) NOT NULL PRIMARY KEY,
  event_type VARCHAR(64) NOT NULL,
  result VARCHAR(64) NOT NULL,
  meta_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_privacy_events_type_time (event_type, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
