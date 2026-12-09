-- M5/M8: VPN connection sessions (metadata only; no traffic content)
CREATE TABLE IF NOT EXISTS vpn_connection_sessions (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  device_id CHAR(26) NULL,
  server_id CHAR(26) NULL,
  mode VARCHAR(32) NOT NULL DEFAULT 'everyday',
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  client_public_key VARCHAR(128) NULL,
  tunnel_address VARCHAR(64) NULL,
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TIMESTAMP NULL,
  KEY idx_vpn_conn_sessions_user (user_id, started_at),
  CONSTRAINT fk_vpn_conn_sessions_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_vpn_conn_sessions_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id) ON DELETE SET NULL,
  CONSTRAINT fk_vpn_conn_sessions_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
