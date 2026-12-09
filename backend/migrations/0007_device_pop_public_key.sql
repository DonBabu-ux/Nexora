-- M2: store the Ed25519 proof-of-possession public key used at registration.
-- Public material only; the corresponding private key never leaves the device.
ALTER TABLE device_public_keys
  ADD COLUMN IF NOT EXISTS pop_public_key VARCHAR(128) NULL AFTER public_key;
