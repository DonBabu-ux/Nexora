-- NEXORA initial schema (Postgres/Supabase). Control plane only.
-- No browsing/DNS/destination history. No private keys stored.

CREATE TABLE IF NOT EXISTS vpn_users (
  id CHAR(26) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  plan_tier VARCHAR(32) NOT NULL DEFAULT 'ESSENTIAL',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vpn_devices (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id),
  device_label VARCHAR(128),
  platform VARCHAR(32) NOT NULL DEFAULT 'android',
  device_fingerprint_hash VARCHAR(128),
  status TEXT NOT NULL DEFAULT 'active',
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vpn_devices_user_status ON vpn_devices(user_id, status);

CREATE TABLE IF NOT EXISTS device_public_keys (
  id CHAR(26) PRIMARY KEY,
  device_id CHAR(26) NOT NULL REFERENCES vpn_devices(id),
  public_key VARCHAR(128) NOT NULL,
  key_version INT NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (device_id, key_version)
);
CREATE INDEX IF NOT EXISTS idx_device_public_keys_device_active ON device_public_keys(device_id, active);

CREATE TABLE IF NOT EXISTS user_sessions (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id),
  device_id CHAR(26) REFERENCES vpn_devices(id),
  refresh_token_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_refresh_hash ON user_sessions(refresh_token_hash);

CREATE TABLE IF NOT EXISTS vpn_server_locations (
  id CHAR(26) PRIMARY KEY,
  country_code CHAR(2) NOT NULL,
  country_name VARCHAR(64) NOT NULL,
  city VARCHAR(64) NOT NULL,
  region_label VARCHAR(64) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (country_code, city)
);

CREATE TABLE IF NOT EXISTS vpn_servers (
  id CHAR(26) PRIMARY KEY,
  location_id CHAR(26) NOT NULL REFERENCES vpn_server_locations(id),
  name VARCHAR(128) NOT NULL,
  hostname VARCHAR(255) NOT NULL,
  public_ip VARCHAR(64) NOT NULL,
  wg_public_key VARCHAR(128),
  wg_port INT NOT NULL DEFAULT 51820,
  status TEXT NOT NULL DEFAULT 'offline',
  capacity_score INT NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vpn_servers_status_location ON vpn_servers(status, location_id);

CREATE TABLE IF NOT EXISTS vpn_server_health (
  id BIGSERIAL PRIMARY KEY,
  server_id CHAR(26) NOT NULL REFERENCES vpn_servers(id),
  status TEXT NOT NULL,
  cpu_pct DECIMAL(5,2),
  mem_pct DECIMAL(5,2),
  active_sessions INT,
  latency_ms DECIMAL(8,2),
  packet_loss_pct DECIMAL(5,2),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_server_health_server_time ON vpn_server_health(server_id, recorded_at);

CREATE TABLE IF NOT EXISTS vpn_plans (
  id CHAR(26) PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(64) NOT NULL,
  price_cents INT NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  device_limit INT NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
