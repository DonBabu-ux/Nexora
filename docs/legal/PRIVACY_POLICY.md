<!--
DRAFT — FOR QUALIFIED KENYAN ADVOCATE REVIEW BEFORE PUBLIC COMMERCIAL LAUNCH.
This document is a product-aligned draft based on the Kenya Konnect codebase as inspected.
It is NOT legal advice, NOT a certification, and NOT evidence of registration/compliance.
Unverified business details are marked [PLACEHOLDER].
-->
# Kenya Konnect Privacy Policy

**Document:** Privacy Policy  
**Version:** v1.0 (Draft)  
**Effective date:** [EFFECTIVE_DATE]  
**Last updated:** [LAST_UPDATED_DATE]  
**Data controller:** [LEGAL_ENTITY_NAME], [REGISTERED_ADDRESS]  
**Privacy contact / DPO:** [PRIVACY_CONTACT_EMAIL] / [DPO_DETAILS_OR_PLACEHOLDER]  
**ODPC registration:** [ODPC_REGISTRATION_NUMBER_OR_NOT_REGISTERED — do not claim if unknown]

This draft describes processing based on the Kenya Konnect codebase as inspected. It must be reviewed by a qualified Kenyan advocate and aligned with actual deployed infrastructure/processors before launch.

## 1. Scope
This Policy covers the Kenya Konnect Android app, control-plane API, and related gateway/provisioning services.

## 2. Information we collect (by actual architecture)
**Account/auth (when you register/sign in):** email address; password (stored only as a secure hash — Argon2id in current backend; never plaintext); optional display name; plan/billing status fields; authentication/session tokens (short-lived access JWT + rotating refresh token hash server-side).  
**Device/connection:** device identifiers/labels provided by the app, WireGuard **public** key (private key stays on-device), device registration/proof-of-possession records, session records (start/end/status/mode/gateway/country), gateway assignment/provisioning metadata.  
**Network/diagnostics (as implemented):** gateway health/latency samples (aggregate), connection/session metadata, app/network error states. On-device egress-IP/geolocation check contacts third-party IP services when the user runs/connects (see “Third parties”).  
**Support/communications:** information you send to support.  
**Not collected by the app code as inspected:** precise GPS location, contact lists, SMS/call logs, browsing-history content, or VPN traffic payload content. Local network operators and internet destinations may still see traffic/metadata as described below.

## 3. VPN traffic, DNS, and “no-logs” (honest)
- Traffic between your device and the selected gateway is encrypted by WireGuard. Your local ISP/network can observe encrypted tunnel metadata (gateway endpoint, timing, volume) but not tunnel payload content.
- The gateway must process packets to forward them to the internet; destination services see traffic from the gateway exit IP. DNS handling depends on configured resolver/gateway behaviour.
- The product aims to minimise collection of browsing/destination history. **Kenya Konnect does NOT claim a verified no-logs policy.** No independent logging audit is asserted. Server/gateway/hosting providers may retain logs per their configuration; actual retention must be verified against deployed infrastructure.

## 4. Why we process data (purposes & lawful bases)
- Provide/authenticate the Service, manage sessions/devices, provision gateways (contractual necessity / legitimate interests).  
- Security, fraud/abuse prevention, troubleshooting, service integrity (legitimate interests / legal obligations where applicable).  
- Legal compliance and enforcement (legal obligation / legitimate interests).  
- Optional communications/consents where used (consent) — not bundled with mandatory Terms acceptance.

## 5. Sharing and processors
We may share data with processors/ infrastructure needed to run the Service: hosting/control-plane provider (current configured endpoint: Render-hosted control plane), database hosting (MySQL), gateway infrastructure operators, email/support providers, and (only if actually enabled) Google/Firebase for auth, payment providers, crash/diagnostics SDKs. **Only processors actually used in deployment should be listed as active.** Current repo reality: Firebase/Google Sign-In not end-to-end configured; no crash/analytics SDK confirmed. We may disclose information if required by lawful request from a competent authority, subject to applicable law.

## 6. International transfers
Gateways/hosting/third-party providers may be outside Kenya. Where transfers occur, we will rely on appropriate safeguards/legal mechanisms required by the Kenya Data Protection Act, 2019 and applicable law (**[TRANSFER_SAFEGUARDS — counsel to confirm]**). User agreement to Terms alone is not treated as a blanket lawful transfer mechanism.

## 7. Retention (verify against deployment)
| Data category | Purpose | Retention (proposed / verify) | Deletion |
|---|---|---|---|
| Account record (email, name, hashed password) | Account/service | Until deletion + [X] days backup window | Delete/anonymise on verified request where lawful |
| Auth sessions / refresh token hashes | Security | Until expiry/revocation + [X] days | Rotated/revoked; purged on schedule |
| Device public keys/registrations | Device-bound access | Until revoked/deleted + [X] | Revoked/removed |
| Connection session metadata | Service, abuse prevention | [X days] | Scheduled purge |
| Gateway/health metrics (aggregate) | Operations | [X days] | Aggregated/purged |
| Support messages | Support/legal | [X months] | Case-closure purge |

**[RETENTION_PERIODS] are placeholders until confirmed against deployed DB/log configuration.**

## 8. Your rights
Subject to applicable law (including Kenya Data Protection Act, 2019), you may have rights to be informed, access, correction, deletion, objection/restriction, portability (where applicable), and to complain to the Office of the Data Protection Commissioner (ODPC). Submit requests to [PRIVACY_CONTACT_EMAIL]. We will verify identity before acting.

## 9. Security
Measures (as designed/implemented): WireGuard encryption, on-device private-key storage, password hashing, JWT access tokens with refresh rotation, device-bound sessions, gateway-agent HMAC/replay protection, access controls. No sensitive operational secrets are disclosed here. Report vulnerabilities to [SUPPORT_EMAIL].

## 10. Children
The Service is not directed to children in violation of applicable law. **[MINIMUM_AGE / CHILD_HANDLING — confirm with counsel]**.

## 11. Cookies / tracking
The Android app does not use browser cookies. It uses local storage for session/preferences. No third-party advertising SDK is confirmed in the inspected codebase. On-device IP-check/geolocation calls (when run) contact external IP services to display observed exit IP.

## 12. Changes and contact
We will post updates with a new version/effective date and notify where appropriate. Contact: [PRIVACY_CONTACT_EMAIL]. ODPC: https://www.odpc.go.ke/ (for complaints).

