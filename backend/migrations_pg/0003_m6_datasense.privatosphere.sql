-- M6: DataSense + PrivateSphere (Postgres/Supabase)

CREATE TABLE IF NOT EXISTS vpn_usage (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  device_id CHAR(26) REFERENCES vpn_devices(id) ON DELETE SET NULL,
  date DATE NOT NULL,
  bytes_up BIGINT NOT NULL DEFAULT 0,
  bytes_down BIGINT NOT NULL DEFAULT 0,
  app_id CHAR(26),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_usage_user_date ON vpn_usage(user_id, date);
CREATE INDEX IF NOT EXISTS idx_usage_device ON vpn_usage(device_id);

CREATE TABLE IF NOT EXISTS private_mesh_networks (
  id CHAR(26) PRIMARY KEY,
  owner_user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  network_name VARCHAR(128) NOT NULL,
  mesh_public_key VARCHAR(256) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  member_count INT NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_pmn_owner ON private_mesh_networks(owner_user_id);

CREATE TABLE IF NOT EXISTS private_mesh_devices (
  id CHAR(26) PRIMARY KEY,
  owner_user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  device_id CHAR(26) NOT NULL REFERENCES vpn_devices(id) ON DELETE CASCADE,
  mesh_public_key VARCHAR(256) NOT NULL,
  role TEXT NOT NULL DEFAULT 'guest',
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ,
  network_id CHAR(26) REFERENCES private_mesh_networks(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_pmd_owner ON private_mesh_devices(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_pmd_device ON private_mesh_devices(device_id);
CREATE INDEX IF NOT EXISTS idx_pmd_network ON private_mesh_devices(network_id);
CREATE INDEX IF NOT EXISTS idx_pmd_role ON private_mesh_devices(role);
