-- RouteShift Phase 5: independent ISP exits per gateway.
-- Additive only. A gateway with no exit rows behaves exactly as before
-- (single default egress). Stores inventory reported/verified out-of-band;
-- never stores any private key material.

CREATE TABLE IF NOT EXISTS gateway_exits (
  id CHAR(26) NOT NULL PRIMARY KEY,
  gateway_id CHAR(26) NOT NULL,
  label VARCHAR(128) NOT NULL,
  isp_name VARCHAR(128) NULL,
  country_code CHAR(2) NULL,
  city VARCHAR(64) NULL,
  public_ip VARCHAR(64) NULL,
  egress_interface VARCHAR(32) NULL,
  status ENUM('active','draining','offline') NOT NULL DEFAULT 'active',
  capacity_score INT NOT NULL DEFAULT 100,
  last_reported_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_gateway_exits_gateway_status (gateway_id, status),
  KEY idx_gateway_exits_country (country_code, city),
  CONSTRAINT fk_gateway_exits_gateway FOREIGN KEY (gateway_id) REFERENCES vpn_servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE gateway_peer_assignments
  ADD COLUMN exit_id CHAR(26) NULL,
  ADD KEY idx_gpa_exit (exit_id),
  ADD CONSTRAINT fk_gpa_exit FOREIGN KEY (exit_id) REFERENCES gateway_exits(id) ON DELETE SET NULL;
