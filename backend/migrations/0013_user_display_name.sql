-- Stage 1 auth repair: persist the registration full name.
-- Additive + nullable: existing users (and pre-migration deployments, which
-- the service tolerates via fallback) are unaffected. No password material
-- changes; hashing remains Argon2id in the application layer.

ALTER TABLE vpn_users
  ADD COLUMN display_name VARCHAR(128) NULL AFTER email;
