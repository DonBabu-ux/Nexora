<!--
DRAFT — FOR QUALIFIED KENYAN ADVOCATE REVIEW BEFORE PUBLIC COMMERCIAL LAUNCH.
This document is a product-aligned draft based on the Kenya Konnect codebase as inspected.
It is NOT legal advice, NOT a certification, and NOT evidence of registration/compliance.
Unverified business details are marked [PLACEHOLDER].
-->
# Kenya Konnect VPN Security & Transparency Notice

**Document:** VPN Security & Transparency Notice  
**Version:** v1.0 (Draft)  
**Effective date:** [EFFECTIVE_DATE]  
**Last updated:** [LAST_UPDATED_DATE]

This notice explains, in plain language, what Kenya Konnect protects and what it does not. It reflects the current WireGuard/Android implementation.

## What the VPN does
- **Encryption in transit (device → gateway):** When connected, your traffic is carried inside a WireGuard tunnel. This protects tunnel contents from local network observers (e.g., public Wi-Fi operators/ISPs) on the path to the gateway.
- **Public IP / virtual location:** Sites you visit see the gateway’s exit IP (and its approximate location), not your direct ISP-assigned IP. This does **not** change your device GPS.
- **Device-bound access:** Your device uses its own keys; the private key stays on your device.

## What your local ISP/network can still see
- That you connected to a VPN gateway (endpoint IP), connection timing, and data volume. They cannot read encrypted tunnel payload.

## What the VPN gateway can observe
- The gateway must process traffic to forward it (source tunnel peer, destination, DNS queries if resolved there, traffic volume/timing). This is why we avoid “no-logs” promises without verification.

## DNS protection
- DNS behaviour depends on the active tunnel/gateway resolver configuration. If DNS goes through the tunnel resolver, local DNS snooping is reduced; misconfiguration can still leak. The app reports DNS leak tests as “not run” unless a real canary test is performed.

## Kill switch
- **Android OS kill switch:** “Block connections without VPN / always-on VPN” is an Android system setting (the app can open settings). It is stronger than in-app handling. In-app disconnect handling is separate.
- If the tunnel fails, traffic protection depends on OS kill-switch state and actual tunnel state.

## Speed / “optimisation”
- VPN routing can add latency or reduce speed depending on gateway distance/load/network. “Smart routing” uses real measurements where available; no speed is guaranteed.

## What a VPN does NOT do
- Does not guarantee anonymity, block all tracking, stop malware/phishing, or protect a compromised device/account.
- Does not hide activity from services you log into, or from endpoint-level threats.

## If the tunnel drops
The app shows real tunnel state; reconnect behaviour depends on native/service state and network changes. Enable Android always-on/lockdown for strongest leak protection (and verify on your device).

