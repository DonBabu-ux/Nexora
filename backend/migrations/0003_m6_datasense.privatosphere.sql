-- M6: Wi-Fi Shield, ThreatSense & DataSense + PrivateSphere migration

-- 0. vpn_apps table (referenced by vpn_usage.app_id below; was missing)
CREATE TABLE IF NOT EXISTS vpn_apps (
  id CHAR(26) NOT NULL PRIMARY KEY,
  package_name VARCHAR(255) NULL,
  app_label VARCHAR(128) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vpn_apps_package (package_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1. vpn_usage table (daily/monthly tracking)
CREATE TABLE IF NOT EXISTS vpn_usage (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  device_id CHAR(26) NULL,
  date DATE NOT NULL,
  bytes_up INT NOT NULL DEFAULT 0,
  bytes_down INT NOT NULL DEFAULT 0,
  app_id CHAR(26) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_usage_user FOREIGN KEY (user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_usage_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id) ON DELETE SET NULL,
  CONSTRAINT fk_usage_app FOREIGN KEY (app_id) REFERENCES vpn_apps(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Indexes for vpn_usage
CREATE INDEX idx_usage_user_date ON vpn_usage(user_id, date);
CREATE INDEX idx_usage_device ON vpn_usage(device_id);

-- 2. private_mesh_networks (mesh network catalog)
CREATE TABLE IF NOT EXISTS private_mesh_networks (
  id CHAR(26) NOT NULL PRIMARY KEY,
  owner_user_id CHAR(26) NOT NULL,
  network_name VARCHAR(128) NOT NULL,
  mesh_public_key VARCHAR(256) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  member_count INT NOT NULL DEFAULT 1,
  CONSTRAINT fk_pmn_owner FOREIGN KEY (owner_user_id) REFERENCES vpn_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Index for private mesh networks
CREATE INDEX idx_pmn_owner ON private_mesh_networks(owner_user_id);

-- 3. private_mesh_devices (mesh ACL + connection status)
CREATE TABLE IF NOT EXISTS private_mesh_devices (
  id CHAR(26) NOT NULL PRIMARY KEY,
  owner_user_id CHAR(26) NOT NULL,
  device_id CHAR(26) NOT NULL,
  mesh_public_key VARCHAR(256) NOT NULL,
  role ENUM('owner', 'member', 'guest') NOT NULL DEFAULT 'guest',
  added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TIMESTAMP NULL,
  network_id CHAR(26) NULL,
  CONSTRAINT fk_pmd_owner FOREIGN KEY (owner_user_id) REFERENCES vpn_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_pmd_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_pmd_network FOREIGN KEY (network_id) REFERENCES private_mesh_networks(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Indexes for private mesh devices
CREATE INDEX pmd_owner ON private_mesh_devices(owner_user_id);
CREATE INDEX pmd_device ON private_mesh_devices(device_id);
CREATE INDEX pmd_network ON private_mesh_devices(network_id);
CREATE INDEX pmd_role ON private_mesh_devices(role);

-- 4. Update vpn_users to add data budget fields (optional, can be in separate table)
-- For now, add a comment noting budget is tracked per-user via the DataSense module

-- 5. Seed sample data for testing (idempotent)
-- Sample mesh network
INSERT IGNORE INTO private_mesh_networks (id, owner_user_id, network_name, mesh_public_key, created_at, member_count)
VALUES (UUID(), UUID(), 'Default Mesh', 'mesh-root-test', NOW(), 1);

-- Sample trusted device
INSERT IGNORE INTO private_mesh_devices (id, owner_user_id, device_id, mesh_public_key, role, added_at, last_seen_at, network_id)
VALUES (UUID(), UUID(), UUID(), 'mesh-device-test', 'owner', NOW(), NOW(), UUID());

