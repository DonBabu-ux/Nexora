-- M5: Gateways & GeoShift (Postgres/Supabase)

ALTER TABLE vpn_server_health ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS gateway_assignments (
  id CHAR(26) PRIMARY KEY,
  entry_server_id CHAR(26) NOT NULL REFERENCES vpn_servers(id) ON DELETE RESTRICT,
  exit_server_id CHAR(26) NOT NULL REFERENCES vpn_servers(id) ON DELETE RESTRICT,
  device_id CHAR(26) NOT NULL REFERENCES vpn_devices(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_ga_device ON gateway_assignments(device_id);
CREATE INDEX IF NOT EXISTS idx_ga_entry ON gateway_assignments(entry_server_id);
CREATE INDEX IF NOT EXISTS idx_ga_exit ON gateway_assignments(exit_server_id);
CREATE INDEX IF NOT EXISTS idx_ga_ended ON gateway_assignments(ended_at);

CREATE TABLE IF NOT EXISTS rotation_policies (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  rotation_interval_minutes INT,
  country_scope TEXT NOT NULL DEFAULT 'any-country',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rp_user ON rotation_policies(user_id);

CREATE TABLE IF NOT EXISTS network_preferences (
  id CHAR(26) PRIMARY KEY,
  user_id CHAR(26) NOT NULL REFERENCES vpn_users(id) ON DELETE CASCADE,
  device_id CHAR(26) REFERENCES vpn_devices(id) ON DELETE SET NULL,
  preferred_country CHAR(2),
  auto_rotate BOOLEAN NOT NULL DEFAULT FALSE,
  rotation_interval_minutes INT,
  mode TEXT NOT NULL DEFAULT 'everyday',
  data_budget_mb_per_day INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_np_user ON network_preferences(user_id);
CREATE INDEX IF NOT EXISTS idx_np_device ON network_preferences(device_id);
CREATE INDEX IF NOT EXISTS idx_np_country ON network_preferences(preferred_country);

-- Seed initial server locations (idempotent)
INSERT INTO vpn_server_locations (id, country_code, country_name, city, region_label, active)
VALUES ('01J00000000000000000000KE1', 'KE', 'Kenya', 'Nairobi', 'Africa', TRUE)
ON CONFLICT (country_code, city) DO NOTHING;
INSERT INTO vpn_server_locations (id, country_code, country_name, city, region_label, active)
VALUES ('01J00000000000000000000DE1', 'DE', 'Germany', 'Berlin', 'Europe', TRUE)
ON CONFLICT (country_code, city) DO NOTHING;
INSERT INTO vpn_server_locations (id, country_code, country_name, city, region_label, active)
VALUES ('01J00000000000000000000US1', 'US', 'United States', 'New York', 'North America', TRUE)
ON CONFLICT (country_code, city) DO NOTHING;
