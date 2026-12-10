-- M3: gateway agent — credentials, durable provisioning operations,
-- peer assignment lifecycle, sync runs, heartbeats, replay-protection nonces.
-- Additive only. Stores public keys and credential HASHES only.
-- Never stores any WireGuard private key (client or gateway).

ALTER TABLE vpn_servers
  ADD COLUMN wg_interface VARCHAR(32) NOT NULL DEFAULT 'wg0';
ALTER TABLE vpn_servers
  ADD COLUMN address_pool_cidr VARCHAR(64) NOT NULL DEFAULT '10.66.0.0/24';
ALTER TABLE vpn_servers
  ADD COLUMN agent_version VARCHAR(64) NULL;
ALTER TABLE vpn_servers
  ADD COLUMN agent_status ENUM('unknown','online','offline') NOT NULL DEFAULT 'unknown';
ALTER TABLE vpn_servers
  ADD COLUMN last_agent_seen_at TIMESTAMP NULL;

CREATE TABLE IF NOT EXISTS gateway_agent_credentials (
  id CHAR(26) NOT NULL PRIMARY KEY,
  server_id CHAR(26) NOT NULL,
  label VARCHAR(128) NULL,
  secret_hash CHAR(64) NOT NULL,
  status ENUM('active','revoked') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMP NULL,
  last_used_at TIMESTAMP NULL,
  KEY idx_gac_server_status (server_id, status),
  CONSTRAINT fk_gac_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gateway_peer_assignments (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  device_id CHAR(26) NOT NULL,
  server_id CHAR(26) NOT NULL,
  public_key VARCHAR(128) NOT NULL,
  tunnel_address VARCHAR(64) NOT NULL,
  status ENUM('PENDING','PROVISIONING','ACTIVE','FAILED','REVOKING','REVOKED','UNKNOWN') NOT NULL DEFAULT 'PENDING',
  operation_id CHAR(26) NULL,
  last_error VARCHAR(512) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- Generated slots enforce "one non-terminal assignment per (server,address)"
  -- and per (server,public key)" at the database level; terminal states
  -- (FAILED/REVOKED) produce NULL and release the slot.
  active_address_slot VARCHAR(128) GENERATED ALWAYS AS (
    CASE WHEN status IN ('PENDING','PROVISIONING','ACTIVE','REVOKING','UNKNOWN')
         THEN CONCAT(server_id, ':', tunnel_address) ELSE NULL END
  ) STORED,
  active_key_slot VARCHAR(192) GENERATED ALWAYS AS (
    CASE WHEN status IN ('PENDING','PROVISIONING','ACTIVE','REVOKING','UNKNOWN')
         THEN CONCAT(server_id, ':', public_key) ELSE NULL END
  ) STORED,
  UNIQUE KEY uq_gpa_active_address (active_address_slot),
  UNIQUE KEY uq_gpa_active_key (active_key_slot),
  KEY idx_gpa_device_status (device_id, status),
  KEY idx_gpa_server_status (server_id, status),
  KEY idx_gpa_user (user_id),
  CONSTRAINT fk_gpa_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_gpa_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_gpa_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gateway_operations (
  id CHAR(26) NOT NULL PRIMARY KEY,
  server_id CHAR(26) NOT NULL,
  assignment_id CHAR(26) NULL,
  type ENUM('PROVISION_PEER','REVOKE_PEER') NOT NULL,
  contract_version VARCHAR(16) NOT NULL DEFAULT '1',
  status ENUM('PENDING','DISPATCHED','SUCCEEDED','FAILED','EXPIRED') NOT NULL DEFAULT 'PENDING',
  payload_json JSON NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  last_error VARCHAR(512) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  dispatched_at TIMESTAMP NULL,
  acked_at TIMESTAMP NULL,
  expires_at TIMESTAMP NULL,
  KEY idx_gop_server_status_created (server_id, status, created_at),
  KEY idx_gop_assignment_status (assignment_id, status),
  CONSTRAINT fk_gop_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id) ON DELETE CASCADE,
  CONSTRAINT fk_gop_assignment FOREIGN KEY (assignment_id) REFERENCES gateway_peer_assignments(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gateway_sync_runs (
  id CHAR(26) NOT NULL PRIMARY KEY,
  server_id CHAR(26) NOT NULL,
  wg_interface VARCHAR(32) NOT NULL DEFAULT 'wg0',
  peers_reported INT NOT NULL DEFAULT 0,
  peers_desired INT NOT NULL DEFAULT 0,
  repairs_queued INT NOT NULL DEFAULT 0,
  unknown_peers INT NOT NULL DEFAULT 0,
  summary_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_gsr_server_created (server_id, created_at),
  CONSTRAINT fk_gsr_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gateway_agent_heartbeats (
  id CHAR(26) NOT NULL PRIMARY KEY,
  server_id CHAR(26) NOT NULL,
  agent_version VARCHAR(64) NULL,
  wg_interface VARCHAR(32) NOT NULL DEFAULT 'wg0',
  interface_up TINYINT(1) NOT NULL DEFAULT 0,
  peer_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_gah_server_created (server_id, created_at),
  CONSTRAINT fk_gah_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gateway_request_nonces (
  id CHAR(26) NOT NULL PRIMARY KEY,
  server_id CHAR(26) NOT NULL,
  nonce_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_grn_server_nonce (server_id, nonce_hash),
  KEY idx_grn_expires (expires_at),
  CONSTRAINT fk_grn_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
