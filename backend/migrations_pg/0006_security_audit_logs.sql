-- Fix: security_audit_logs table (used by device revocation/admin audit)
CREATE TABLE IF NOT EXISTS security_audit_logs (
  id CHAR(26) PRIMARY KEY,
  actor_type VARCHAR(32),
  actor_id CHAR(26),
  action VARCHAR(128) NOT NULL,
  target_type VARCHAR(64),
  target_id VARCHAR(64),
  meta_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_action_time ON security_audit_logs(action, created_at);
