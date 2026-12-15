<!--
DRAFT — FOR QUALIFIED KENYAN ADVOCATE REVIEW BEFORE PUBLIC COMMERCIAL LAUNCH.
This document is a product-aligned draft based on the Kenya Konnect codebase as inspected.
It is NOT legal advice, NOT a certification, and NOT evidence of registration/compliance.
Unverified business details are marked [PLACEHOLDER].
-->
# Kenya Konnect Terms and Conditions

**Document:** Terms and Conditions  
**Version:** v1.0 (Draft)  
**Effective date:** [EFFECTIVE_DATE]  
**Last updated:** [LAST_UPDATED_DATE]  
**Legal entity:** [LEGAL_ENTITY_NAME]  
**Registered address:** [REGISTERED_ADDRESS]  
**Support contact:** [SUPPORT_EMAIL]  
**Privacy contact:** [PRIVACY_CONTACT_EMAIL]

## 1. Introduction
Kenya Konnect is an Android VPN and network-privacy application. It provides an encrypted WireGuard tunnel between a user's device and a selected gateway, device-bound authentication, and gateway selection features (“RouteShift/GeoShift”) where real gateways are available. These Terms govern use of the Kenya Konnect mobile application, related APIs/control plane, and gateway services (the “Service”).

These Terms are a draft and require review by a qualified Kenyan advocate before public commercial launch.

## 2. Eligibility and accounts
You may use the Service only if you can lawfully enter into these Terms and comply with applicable law. If you use the Service on behalf of another person or organisation, you confirm you have authority to bind them. Age requirements and guardian consent obligations depend on applicable law and product policy; **[MINIMUM_AGE_POLICY — confirm with counsel]** applies.

## 3. Account registration and security
The app supports (as implemented): email/password registration and login, and a local “guest” mode. Google sign-in is shown only when genuinely configured; it is not active in the current build unless configured end-to-end.

You must provide accurate information, keep credentials confidential, and notify us of suspected unauthorised access at [SUPPORT_EMAIL]. You are responsible for activity under your account except where caused by our proven failure to apply reasonable security measures. Each credential field is independent; the app must not auto-fill identity fields with unrelated values.

## 4. The VPN service (how it actually works)
- **Tunnelling.** When you connect, the app requests Android VPN permission and establishes a WireGuard tunnel from your device to a provisioned gateway peer. The tunnel encrypts traffic between your device and that gateway.
- **Virtual location / IP.** A connected gateway may cause internet services to see the gateway’s public exit IP/location. This changes apparent IP/location, not your device GPS/physical location.
- **Availability.** Gateways, countries, cities, latency, and capacity are shown only when backed by real registered/healthy infrastructure. The Service may be unavailable, interrupted, limited, or changed (maintenance, capacity, network conditions, gateway health, device/network limits).
- **No guarantees.** We do not guarantee uninterrupted service, specific speeds, particular exit locations at all times, or availability in any country where no real gateway is deployed.

## 5. Guest access
Guest mode is local to the device and limited. Guest users may browse the app but cannot perform account-bound protected actions (and cannot start an account-bound VPN tunnel) unless/until the app explicitly supports a secure guest-to-account/device-bound flow. Guest sessions may expire and may be device-limited. Guest access must not be used to bypass security or abuse limits.

## 6. Subscriptions, payments, and refunds
The codebase contains plan/billing UI surfaces, but **no live pricing, billing processor, refund period, or paid plan offer is represented as active unless actually configured**. If paid plans are introduced: prices, taxes, renewal/cancellation, and refund terms will be disclosed before purchase. **[PAYMENT_PROVIDER / PRICING / REFUND_POLICY — insert only when implemented]**.

## 7. Acceptable use
You must comply with the Acceptable Use Guidelines (v1.0) incorporated by reference. Using the Service does not make unlawful conduct lawful.

## 8. Prohibited conduct
You must not use the Service to: gain or attempt unauthorised access to systems/data; commit or facilitate cybercrime, fraud, phishing, identity theft, malware/ransomware distribution, or unlawful interception; harass, threaten, or abuse others; attack, scan, probe, or disrupt infrastructure (including Kenya Konnect/gateway infrastructure) without authorisation; interfere with other users; evade security/access controls unlawfully; or violate applicable law (including Kenya’s Computer Misuse and Cybercrimes Act as applicable) or third-party rights.

## 9. Security and privacy (honest limits)
We apply reasonable technical measures (see Privacy Policy / Security Notice) including encrypted tunnelling, hashed passwords (Argon2id/bcrypt as configured), device-bound keys/proof-of-possession, and access controls. **No system is perfectly secure.** The Service does not guarantee absolute privacy, anonymity, or protection against all threats, monitoring, malware, or endpoint compromise.

## 10. Availability, changes, suspension, termination
We may modify, suspend, or discontinue features/gateways. We may suspend or terminate access, devices, or sessions for suspected abuse, security risk, non-payment (if applicable), legal obligation, or breach of these Terms, with notice where practicable. You may stop using the Service and request account deletion at [PRIVACY_CONTACT_EMAIL].

## 11. Intellectual property
Kenya Konnect branding, logos, software, and content are owned by [LEGAL_ENTITY_NAME] or its licensors, except open-source components under their licences.

## 12. Disclaimers
To the extent permitted by applicable law, the Service is provided “as is” and “as available”. We disclaim warranties not permitted to be excluded. Nothing in these Terms excludes or limits liability or rights that cannot lawfully be excluded or limited under applicable Kenyan law or other mandatory consumer protections.

## 13. Limitation of liability
To the maximum extent permitted by applicable law, [LEGAL_ENTITY_NAME] is not liable for indirect, incidental, special, consequential, or punitive losses, or loss of data/profits/goodwill arising from use of the Service. Our aggregate liability for claims relating to the Service is limited to **[LIABILITY_CAP — counsel to set]** or the amount you paid us in the [PERIOD] before the claim, whichever is greater where required by law. This does not limit liability for fraud, wilful misconduct, or other liability that cannot be limited by law.

## 14. Changes to these Terms
We may update these Terms. We will provide the version/effective date and, for material changes, reasonable notice in-app or by other appropriate means. Continued use after the effective date may constitute acceptance where lawful; where renewed explicit acceptance is required, we will request it.

## 15. Governing law and disputes
These Terms are proposed to be governed by the laws of Kenya, subject to mandatory applicable law in the user’s jurisdiction and legal review. Venue/dispute process: **[DISPUTE_RESOLUTION / COURTS — counsel to confirm]**.

## 16. Contact
[LEGAL_ENTITY_NAME] — [REGISTERED_ADDRESS]. Support: [SUPPORT_EMAIL]. Privacy: [PRIVACY_CONTACT_EMAIL].

