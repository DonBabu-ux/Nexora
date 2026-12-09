-- NEXORA initial schema (M1/M2 foundation). MySQL 8 / InnoDB.
-- IMPORTANT: No browsing/DNS/destination history. No private keys stored.

CREATE TABLE IF NOT EXISTS vpn_users (
  id CHAR(26) NOT NULL PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('active','suspended','deleted') NOT NULL DEFAULT 'active',
  plan_tier VARCHAR(32) NOT NULL DEFAULT 'ESSENTIAL',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vpn_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vpn_devices (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  device_label VARCHAR(128) NULL,
  platform VARCHAR(32) NOT NULL DEFAULT 'android',
  device_fingerprint_hash VARCHAR(128) NULL,
  status ENUM('active','revoked') NOT NULL DEFAULT 'active',
  last_seen_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_vpn_devices_user_status (user_id, status),
  CONSTRAINT fk_vpn_devices_user FOREIGN KEY (user_id) REFERENCES vpn_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS device_public_keys (
  id CHAR(26) NOT NULL PRIMARY KEY,
  device_id CHAR(26) NOT NULL,
  public_key VARCHAR(128) NOT NULL,
  key_version INT NOT NULL DEFAULT 1,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_device_public_key (device_id, key_version),
  KEY idx_device_public_keys_device_active (device_id, active),
  CONSTRAINT fk_device_public_keys_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_sessions (
  id CHAR(26) NOT NULL PRIMARY KEY,
  user_id CHAR(26) NOT NULL,
  device_id CHAR(26) NULL,
  refresh_token_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user_sessions_user (user_id),
  KEY idx_user_sessions_refresh_hash (refresh_token_hash),
  CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES vpn_users(id),
  CONSTRAINT fk_user_sessions_device FOREIGN KEY (device_id) REFERENCES vpn_devices(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vpn_server_locations (
  id CHAR(26) NOT NULL PRIMARY KEY,
  country_code CHAR(2) NOT NULL,
  country_name VARCHAR(64) NOT NULL,
  city VARCHAR(64) NOT NULL,
  region_label VARCHAR(64) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_location (country_code, city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vpn_servers (
  id CHAR(26) NOT NULL PRIMARY KEY,
  location_id CHAR(26) NOT NULL,
  name VARCHAR(128) NOT NULL,
  hostname VARCHAR(255) NOT NULL,
  public_ip VARCHAR(64) NOT NULL,
  wg_public_key VARCHAR(128) NULL,
  wg_port INT NOT NULL DEFAULT 51820,
  status ENUM('active','draining','offline','maintenance') NOT NULL DEFAULT 'offline',
  capacity_score INT NOT NULL DEFAULT 100,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_vpn_servers_status_location (status, location_id),
  CONSTRAINT fk_vpn_servers_location FOREIGN KEY (location_id) REFERENCES vpn_server_locations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vpn_server_health (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  server_id CHAR(26) NOT NULL,
  status ENUM('healthy','degraded','down') NOT NULL,
  cpu_pct DECIMAL(5,2) NULL,
  mem_pct DECIMAL(5,2) NULL,
  active_sessions INT NULL,
  latency_ms DECIMAL(8,2) NULL,
  packet_loss_pct DECIMAL(5,2) NULL,
  recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_server_health_server_time (server_id, recorded_at),
  CONSTRAINT fk_server_health_server FOREIGN KEY (server_id) REFERENCES vpn_servers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vpn_plans (
  id CHAR(26) NOT NULL PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(64) NOT NULL,
  price_cents INT NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  device_limit INT NOT NULL DEFAULT 1,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vpn_plans_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
