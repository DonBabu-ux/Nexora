-- RouteShift Phase 6: gateway roles and authenticated entry<->exit links.
-- Additive only. Single-hop behaviour is unchanged when no link is active.
-- Link WireGuard private keys are generated on each gateway host and are
-- NEVER stored here; only public keys, endpoints, and link addresses are.

ALTER TABLE vpn_servers
  ADD COLUMN role ENUM('entry','exit','both') NOT NULL DEFAULT 'both',
  ADD COLUMN link_wg_public_key VARCHAR(128) NULL,
  ADD COLUMN link_endpoint VARCHAR(255) NULL,
  ADD COLUMN link_wg_interface VARCHAR(32) NULL;

CREATE TABLE IF NOT EXISTS gateway_links (
  id CHAR(26) NOT NULL PRIMARY KEY,
  entry_server_id CHAR(26) NOT NULL,
  exit_server_id CHAR(26) NOT NULL,
  entry_link_address VARCHAR(64) NOT NULL,
  exit_link_address VARCHAR(64) NOT NULL,
  status ENUM('pending','active','down','failed','revoked') NOT NULL DEFAULT 'pending',
  entry_acked_at TIMESTAMP NULL,
  exit_acked_at TIMESTAMP NULL,
  last_error VARCHAR(512) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_gateway_links_entry (entry_server_id, status),
  KEY idx_gateway_links_exit (exit_server_id, status),
  UNIQUE KEY uq_gateway_links_pair (entry_server_id, exit_server_id),
  CONSTRAINT fk_gl_entry FOREIGN KEY (entry_server_id) REFERENCES vpn_servers(id) ON DELETE CASCADE,
  CONSTRAINT fk_gl_exit FOREIGN KEY (exit_server_id) REFERENCES vpn_servers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE gateway_assignments
  ADD COLUMN peer_assignment_id CHAR(26) NULL,
  ADD COLUMN exit_id CHAR(26) NULL,
  ADD COLUMN link_id CHAR(26) NULL,
  ADD COLUMN reason VARCHAR(128) NULL,
  ADD KEY idx_ga_peer_assignment (peer_assignment_id),
  ADD CONSTRAINT fk_ga_peer_assignment FOREIGN KEY (peer_assignment_id) REFERENCES gateway_peer_assignments(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_ga_exit_route FOREIGN KEY (exit_id) REFERENCES gateway_exits(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_ga_link FOREIGN KEY (link_id) REFERENCES gateway_links(id) ON DELETE SET NULL;
