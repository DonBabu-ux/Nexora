-- Fix: security_audit_logs table (used by device revocation/admin audit)
CREATE TABLE IF NOT EXISTS security_audit_logs (
  id CHAR(26) NOT NULL PRIMARY KEY,
  actor_type VARCHAR(32) NULL,
  actor_id CHAR(26) NULL,
  action VARCHAR(128) NOT NULL,
  target_type VARCHAR(64) NULL,
  target_id VARCHAR(64) NULL,
  meta_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_security_audit_logs_action_time (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
