-- M5: Global Gateways & GeoShift migration
-- Adds gateway infrastructure, GeoShift rotation, network preferences, and multi-hop tracking.

-- 1. Server locations table (if not already created) --
-- (Assumes 0001_init.sql already has vpn_server_locations; this adds indexes and a few columns)

-- 2. vpn_server_health refinement (add columns if needed) --
ALTER TABLE vpn_server_health ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 3. gateway_assignments table (multi-hop entry/exit tracking) --
CREATE TABLE IF NOT EXISTS gateway_assignments (
  id CHAR(26) NOT NULL PRIMARY KEY,
  entry_server_id CHAR(26) NOT NULL,
  exit_server_id CHAR(26) NOT NULL,
  device_id CHAR(26) NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TIMESTAMP NULL,
  CONSTRAINT fk_ga_entry FOREIGN KEY (entry_server_id) REFERENCES vpn_servers(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ga_exit FOREIGN KEY (exit_server_id) REFERENCES vpn_servers(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ga_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. Indexes for gateway assignments
CREATE INDEX IF NOT EXISTS idx_ga_device ON gateway_assignments(device_id);
CREATE INDEX IF NOT EXISTS idx_ga_entry ON gateway_assignments(entry_server_id);
CREATE INDEX IF NOT EXISTS idx_ga_exit ON gateway_assignments(exit_server_id);
CREATE INDEX IF NOT EXISTS idx_ga_ended ON gateway_assignments(ended_at);

-- 5. rotation_policies table (user-configured IP rotation settings) --
CREATE TABLE IF NOT EXISTS rotation_policies (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  rotation_interval_minutes INT NULL,
  country_scope ENUM('same-country', 'any-country') NOT NULL DEFAULT 'any-country',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_rp_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. Index for rotation policies
CREATE INDEX IF NOT EXISTS idx_rp_user ON rotation_policies(user_id);

-- 7. network_preferences table (per-device connection preferences) --
CREATE TABLE IF NOT EXISTS network_preferences (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  device_id CHAR(26) NULL,
  preferred_country CHAR(2) NULL,
  auto_rotate TINYINT(1) NOT NULL DEFAULT 0,
  rotation_interval_minutes INT NULL,
  mode ENUM('everyday', 'fortress', 'maxPrivacy', 'economy') NOT NULL DEFAULT 'everyday',
  data_budget_mb_per_day INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_np_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_np_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. Indexes for network preferences
CREATE INDEX IF NOT EXISTS idx_np_user ON network_preferences(user_id);
CREATE INDEX IF NOT EXISTS idx_np_device ON network_preferences(device_id);
CREATE INDEX IF NOT EXISTS idx_np_country ON network_preferences(preferred_country);

-- 8. Update vpn_servers to add capacity_score default if missing --
ALTER TABLE vpn_servers MODIFY capacity_score INT NOT NULL DEFAULT 100;

-- 9. Seed initial server locations for KE, DE, US (idempotent -- skip if already present) --
-- Kenya
INSERT IGNORE INTO vpn_server_locations (id, country_code, country_name, city, region_label, active)
VALUES (UUID(), 'KE', 'Kenya', 'Nairobi', 'Africa', TRUE);

-- Germany
INSERT IGNORE INTO vpn_server_locations (id, country_code, country_name, city, region_label, active)
VALUES (UUID(), 'DE', 'Germany', 'Berlin', 'Europe', TRUE);

-- United States
INSERT IGNORE INTO vpn_server_locations (id, country_code, country_name, city, region_label, active)
VALUES (UUID(), 'US', 'United States', 'New York', 'North America', TRUE);

-- 10. Seed initial rotation policy (disabled by default) --
INSERT IGNORE INTO rotation_policies (id, user_id, enabled, country_scope)
VALUES (UUID(), UUID(), FALSE, 'any-country');

