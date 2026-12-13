-- RouteShift Phase 4: gateway ownership, visibility, registration lifecycle,
-- and one-time enrolment tokens for user-owned private gateways.
-- Additive only. Existing rows default to managed/verified (no backfill).
-- Stores token HASHES only; never any WireGuard private key or raw secret.

ALTER TABLE vpn_servers
  ADD COLUMN ownership_type ENUM('managed','private') NOT NULL DEFAULT 'managed',
  ADD COLUMN owner_user_id CHAR(26) NULL,
  ADD COLUMN visibility ENUM('public','owner_only') NOT NULL DEFAULT 'public',
  ADD COLUMN display_name VARCHAR(128) NULL,
  ADD COLUMN registration_status ENUM('pending_verification','verified','suspended','revoked') NOT NULL DEFAULT 'verified',
  ADD COLUMN verified_at TIMESTAMP NULL,
  ADD COLUMN suspended_at TIMESTAMP NULL,
  ADD COLUMN revoked_at TIMESTAMP NULL,
  ADD KEY idx_vpn_servers_owner_status (owner_user_id, registration_status),
  ADD KEY idx_vpn_servers_ownership_status (ownership_type, status),
  ADD CONSTRAINT fk_vpn_servers_owner FOREIGN KEY (owner_user_id) REFERENCES vpn_users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT chk_vpn_servers_ownership CHECK (
    (ownership_type = 'managed' AND owner_user_id IS NULL)
    OR (ownership_type = 'private' AND owner_user_id IS NOT NULL)
  );

CREATE TABLE IF NOT EXISTS gateway_enrollments (
  id CHAR(26) NOT NULL PRIMARY KEY,
  gateway_id CHAR(26) NOT NULL,
  owner_user_id CHAR(26) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  agent_public_key VARCHAR(128) NULL,
  status ENUM('pending','consumed','expired','revoked') NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMP NOT NULL,
  consumed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_gateway_enrollments_token_hash (token_hash),
  KEY idx_gateway_enrollments_gateway (gateway_id, status),
  CONSTRAINT fk_ge_gateway FOREIGN KEY (gateway_id) REFERENCES vpn_servers(id) ON DELETE CASCADE,
  CONSTRAINT fk_ge_owner FOREIGN KEY (owner_user_id) REFERENCES vpn_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
