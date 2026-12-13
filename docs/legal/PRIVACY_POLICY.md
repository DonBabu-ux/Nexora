# Kenya Konnect Privacy Policy

Last updated: 2026-06-10

Kenya Konnect is designed to provide secure connectivity, privacy protection, and network intelligence with honest, transparent behavior. This policy explains what we collect, what we do **not** collect, and how we handle data.

## 1. What Kenya Konnect Is
Kenya Konnect is an intelligent network platform. Its core transport uses VPN technology (WireGuard) to protect traffic on untrusted networks. Kenya Konnect also includes optional Wi-Fi protection, threat-blocking, and usage insights features.

## 2. Data We Do Not Collect
Kenya Konnect is built to minimize data. We do **not**:
- Collect or store your browsing history.
- Log the DNS queries you make through the tunnel for content tracking.
- Log destination websites you visit.
- Inspect or sell your traffic contents.
- Store your device's WireGuard private keys (private keys are generated and kept on your device).

## 3. Data We Collect (Minimal, Service-Operation)
To operate the service we collect:
- **Account data:** email address, account status, plan/tier.
- **Device data:** device identifier, platform, device label (if provided), device registration status, last-seen timestamp, and the device's WireGuard *public* key (not private key).
- **Connection metadata (limited):** session start/end time, selected server/region, connection status, and failure reasons. This is used for reliability and abuse prevention, not content tracking.
- **Usage totals (DataSense):** aggregate bytes up/down totals and per-app totals *only when you enable DataSense*. DataSense is consent-based and stores totals/aggregates, not traffic contents.
- **Billing data:** plan purchased, payment reference/transaction status, amount, currency, timestamps. Payment card/mobile-money details are handled by the payment provider (e.g., Paystack) and are not stored on Kenya Konnect servers.
- **Security/audit logs (control plane):** admin actions and security-relevant events (e.g., failed webhook signatures) for protecting the service.

## 4. Wi-Fi Shield
Wi-Fi Shield evaluates network characteristics on-device (e.g., open/weak Wi-Fi, captive portal indicators, network changes) to warn you and/or auto-connect protection based on your settings. Trusted-network lists are stored according to your settings. Wi-Fi Shield does not report the content of your traffic.

## 5. ThreatSense
ThreatSense can block known malicious domains/categories using blocklists. When enabled in DNS-blocking mode, DNS resolution for blocked categories is prevented. Kenya Konnect does not use this to build a browsing history profile.

## 6. Payments
Payments are processed by Paystack (and other providers where configured). We receive payment confirmations via verified server-side webhooks. We never activate a paid subscription based solely on an unverified client claim.

## 7. Data Retention
- Account/device records are kept while your account is active.
- Session/connection metadata and aggregate usage are retained only as long as needed for service operation, support, and accounting, then deleted or aggregated.
- Security/audit logs are retained for a limited period appropriate for incident response.

## 8. Security
We use industry-standard protections: TLS for control-plane APIs, hashed passwords (Argon2id), signed tokens, least-privilege access, and audited admin actions. No system can be guaranteed perfectly secure; we make honest, defensible claims and continuously harden the platform.

## 9. Your Choices
- You can use Essential features without enabling DataSense.
- You can revoke devices and log out sessions.
- You can request account deletion/support through official channels.

## 10. Children
Kenya Konnect is not directed to children under 13 (or the minimum age required by local law).

## 11. Changes
We may update this policy. Material changes will be communicated through the app or website.

## 12. Contact
For privacy questions, contact the Kenya Konnect support channel configured in the app/website.
