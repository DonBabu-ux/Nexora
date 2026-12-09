-- M5/M8: VPN connection sessions (metadata only; no traffic content)
CREATE TABLE IF NOT EXISTS vpn_connection_sessions (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  device_id CHAR(26) REFERENCES vpn_devices(id) ON DELETE SET NULL,
  server_id CHAR(26) REFERENCES vpn_servers(id) ON DELETE SET NULL,
  mode TEXT NOT NULL DEFAULT 'everyday',
  status TEXT NOT NULL DEFAULT 'pending',
  client_public_key VARCHAR(128),
  tunnel_address VARCHAR(64),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_vpn_conn_sessions_user ON vpn_connection_sessions(user_id, started_at);
