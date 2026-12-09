# NEXORA — Intelligent Network Platform (Authoritative Project Brief)

> **Status:** Authoritative specification supplied by the user. Save to memory as requested.
> **Saved:** 2026-12-08
> **Rule:** Do not overwrite or summarize away this spec. Preserve all requirements unless the user explicitly revises them. If the user sends a continuation, append it to this file (do not replace earlier requirements).
> **Note:** The prompt as received ends mid-section at "9. DATABASE AND API DESIGN / Initial API endpoints / Device management: - GET /api/...." and appears truncated. Treat this as incomplete; append any continuation the user provides.

---

MASTER PROJECT PROMPT: NEXORA — INTELLIGENT NETWORK PLATFORM

1. YOUR ROLE

Act as a senior network architect, VPN engineer, Android systems developer, cybersecurity engineer, backend engineer, product designer, DevOps engineer and commercial technology strategist.

Your assignment is to architect and progressively build NEXORA, a next-generation commercial intelligent network platform.

Do not approach this as an ordinary VPN application.

The objective is to create a unified platform that combines secure internet connectivity, intelligent network optimization, privacy protection, network intelligence, data management, private networking and advanced security.

VPN technology is the foundation, not the entire product.

Think beyond conventional VPN applications. Identify opportunities to create genuinely useful networking capabilities that differentiate NEXORA from existing commercial VPN services.

The product must be technically achievable, commercially sustainable, scalable and secure.

---

2. PRODUCT IDENTITY AND VISION

Project name: NEXORA (working name; verify trademark and domain availability before finalizing).

Product category: Intelligent Network Platform.

Tagline: Your internet. Your intelligence. Your control.

Business model: Commercial.

Initial platform: Android.

Long-term ambition: Global availability across consumer and business markets.

Initial budget: Low. Infrastructure and development costs must be carefully controlled.

Target audience: Everyone, from ordinary internet users to privacy-conscious users, travellers, remote workers, developers and businesses.

Core vision

NEXORA should become a platform that intelligently manages how devices connect to the internet.

It should:

- Protect internet traffic.
- Protect users on public Wi-Fi.
- Reduce unnecessary exposure to internet providers.
- Detect network threats.
- Automatically select better network routes.
- Manage data consumption.
- Support IP and virtual-location changes.
- Connect trusted devices privately.
- Recover intelligently when connectivity fails.
- Introduce advanced multipath connectivity.
- Provide understandable, transparent security controls.

The application should not simply offer a list of VPN servers. It should understand the user's network conditions and make intelligent decisions.

---

3. CORE PRODUCT ENGINES

Design NEXORA as a unified platform with the following interconnected engines.

ENGINE 1: ADAPTIVE NETWORK INTELLIGENCE (ANI)

Create an intelligent networking engine that continuously evaluates network conditions.

Capabilities:

1. Measure latency, jitter, packet loss and connection stability.
2. Evaluate available VPN gateways.
3. Detect congestion and degraded routes.
4. Recommend or automatically select the most suitable gateway.
5. Detect unstable Wi-Fi connections.
6. Monitor transitions between Wi-Fi and mobile data.
7. Predict possible connectivity interruptions using available historical and real-time signals.
8. Learn user-approved connection preferences.
9. Maintain a reliable connection without unnecessary reconnections.
10. Provide an understandable explanation whenever the engine changes a connection.

Introduce a concept called Network DNA.

Network DNA should represent a privacy-conscious profile of network performance and user-approved preferences.

It can learn:

- Preferred connection types.
- Typical latency.
- Network stability.
- Preferred regions.
- Data consumption patterns.
- Connection reliability.

Use local processing wherever practical. Do not collect browsing history or unnecessary personal information to train the intelligence engine.

The engine must not make decisions based on invented or unavailable measurements.

ENGINE 2: PRIVACY GUARDIAN

Build a comprehensive privacy protection system.

Capabilities:

- Full-tunnel VPN protection.
- DNS leak detection.
- IPv6 leak detection and protection.
- Public IP verification.
- VPN connection integrity monitoring.
- App-level VPN coverage visibility.
- Connection interruption detection.
- Privacy diagnostics.
- Secure DNS.
- Privacy status dashboard.
- Security explanations understandable to ordinary users.

Introduce a Privacy Score, calculated from real, verifiable security checks.

Never manufacture a score or claim protection that has not been tested.

ENGINE 3: FORTRESS MODE

Create an advanced public-network security mode.

When enabled, Fortress Mode should apply the strongest supported network protections.

Requirements:

1. Route internet traffic through the VPN tunnel.
2. Enable fail-closed behavior where supported.
3. Prevent traffic from silently escaping outside the tunnel.
4. Protect DNS requests.
5. Handle IPv6 securely.
6. Restrict unsolicited inbound connections.
7. Restrict unnecessary local-network communication.
8. Enable ThreatSense protection.
9. Detect suspicious Wi-Fi conditions.
10. Monitor VPN integrity.
11. Automatically activate on untrusted Wi-Fi networks when configured.
12. Warn users before changing network security settings.

Where Android supports Always-on VPN and Block connections without VPN, explain how these features can be enabled and integrate with them appropriately.

Do not claim that every Android manufacturer implements VPN behavior identically. Test across supported Android versions and devices.

Fortress Mode must remain functional when the user changes networks, locks the screen or temporarily loses connectivity.

ENGINE 4: ISP PRIVACY SHIELD

Build a system designed to reduce the visibility of a user's internet activity to their internet service provider.

Requirements:

- Full-tunnel encrypted VPN traffic.
- Secure DNS resolution.
- IPv4 and IPv6 leak protection.
- Connection integrity monitoring.
- Optional multi-hop routing.
- Clear privacy status.
- Automatic detection of tunnel failures.

The system must communicate honestly about what an ISP can observe.

A properly configured VPN generally prevents the ISP from directly seeing the websites and DNS destinations carried inside the encrypted tunnel. However, the ISP can still observe that the user is connecting to a VPN endpoint, along with timing and traffic volume.

The VPN operator becomes a trusted intermediary and must be subject to strict privacy controls.

Never advertise NEXORA as making users completely invisible or anonymous.

ENGINE 5: GEOSHIFT — INTELLIGENT IP AND LOCATION MANAGEMENT

Develop a sophisticated IP and virtual-location management system.

The user should have control over how their public internet-facing IP address changes.

Implement the following modes:

A. Stable Identity

Maintain the same exit IP and region for the duration of a session where possible.

B. IP Rotation

Change the public exit IP while remaining within the selected country.

C. GeoShift

Allow the user to change their virtual internet location between supported countries.

D. Multi-Hop

Route traffic through multiple VPN gateways.

E. Intelligent Rotation

Allow user-configured rotation policies based on time, connection events or selected preferences.

Important requirements:

- Rotation must be deliberate and secure.
- Never expose the real IP during a transition.
- Avoid unnecessary reconnections.
- Warn users when rotation may interrupt active sessions.
- Allow users to disable automatic rotation.
- Avoid unnecessary rotation during banking or sensitive transactions.
- Display the actual connected exit location.
- Explain that IP geolocation is not always accurate.
- Explain that changing a VPN IP does not change the device's GPS location.

For multi-hop, design the architecture so that the entry gateway and exit gateway have appropriately separated knowledge.

Evaluate the privacy implications of gateway collusion and traffic correlation.

ENGINE 6: WI-FI SHIELD

Develop a dedicated system for protecting users on public and unfamiliar Wi-Fi networks.

This is a major product priority.

The application should help protect users when connecting to:

- Airport Wi-Fi.
- Hotel Wi-Fi.
- Restaurant Wi-Fi.
- University Wi-Fi.
- Shopping-centre Wi-Fi.
- Public hotspots.
- Unfamiliar shared networks.

Capabilities:

1. Detect open and weakly secured networks where information is available.
2. Identify suspicious network changes.
3. Detect unusual gateway and DNS behavior where technically possible.
4. Warn users about potentially unsafe Wi-Fi.
5. Automatically activate VPN protection.
6. Restrict unnecessary local-network access.
7. Prevent unsolicited inbound connections where supported.
8. Maintain secure DNS.
9. Monitor the VPN tunnel.
10. Support automatic transition to mobile data when permitted by the user.
11. Warn users about mobile-data charges.
12. Remember trusted Wi-Fi networks with user consent.

Captive portal handling

Some public Wi-Fi networks require a login page, payment or acceptance of terms before internet access is granted.

NEXORA must support legitimate captive portal authentication.

Implement a controlled, temporary portal-authentication process and restore VPN enforcement immediately after the network grants access.

Never permanently disable security protections just to make a captive portal work.

Important restriction

Do not attempt to bypass Wi-Fi passwords, payment requirements, captive portal authentication, network-owner access restrictions or other access controls.

NEXORA should protect the user while using a network, not defeat the network owner's authorization system.

---

4. ADVANCED NETWORKING FEATURES

ENGINE 7: PATHFUSION — MULTIPATH CONNECTIVITY

Build a system that improves connection reliability across available network interfaces.

Initially support:

- Wi-Fi monitoring.
- Mobile-data monitoring.
- Automatic failover.
- Connection recovery.
- Session-aware reconnection.
- Gateway health evaluation.
- Network switching without unnecessary application disruption.

Long-term objective:

Implement true multipath connectivity where technically feasible.

Investigate:

- Multipath TCP.
- Multipath QUIC.
- Application-level path selection.
- Server-side multipath routing.
- Android VpnService network handling.

Do not assume WireGuard automatically combines Wi-Fi and mobile data bandwidth.

True aggregation requires compatible transport protocols, routing and server infrastructure.

Develop failover first, then introduce true multipath as a separately tested capability.

Never promise doubled internet speeds without measured evidence.

ENGINE 8: DATASENSE

Create an intelligent data-management engine.

Capabilities:

- Daily data consumption.
- Monthly data consumption.
- Per-application usage where Android permits.
- Data budgets.
- Usage alerts.
- Consumption forecasts.
- Network-specific usage.
- Data-saving profiles.
- Wi-Fi versus mobile-data awareness.

Allow users to establish data limits and receive warnings before exceeding them.

Be transparent about Android permissions and usage-measurement limitations.

Never claim that NEXORA saves a specific percentage of data unless this has been measured.

ENGINE 9: PRIVATESPHERE

Build private networking between trusted devices.

Users should be able to securely connect their:

- Android phones.
- Laptops.
- Tablets.
- Home computers.
- Other authorized devices.

Capabilities:

1. Private device identities.
2. Device registration and revocation.
3. Private network addresses.
4. Trusted-device groups.
5. Access-control lists.
6. Temporary device access.
7. Permanent device access.
8. Secure file transfer.
9. Remote access to authorized devices.
10. Optional exit gateways.
11. Device connection status.
12. Private network administration.

Study the separation between control plane and data plane used by modern mesh networking systems.

Use WireGuard-based encrypted connections where appropriate.

A device must never gain access to a private network simply because it knows another device's address.

Every connection must be authenticated and authorized.

ENGINE 10: THREATSENSE

Build a privacy-conscious threat protection engine.

Capabilities:

- Malicious-domain detection.
- Phishing-domain blocking.
- Malware-related domain blocking.
- Threat intelligence feeds.
- DNS-based filtering.
- Locally cached threat lists.
- Threat-feed updates.
- Security alerts.
- User-controlled filtering profiles.

Use trusted threat intelligence sources and validate their update mechanisms.

Do not secretly inspect users' browsing content.

Do not collect browsing histories to provide threat protection.

Explain why a domain was blocked and allow appropriate user controls.

ENGINE 11: LEAK SENTINEL

Build a dedicated system that continuously verifies whether the VPN is protecting traffic correctly.

Monitor:

- Public IP.
- DNS resolution.
- IPv4 routing.
- IPv6 routing.
- VPN connection state.
- Tunnel interruption.
- Network transitions.
- Unexpected route changes.
- IP rotation transitions.
- Kill-switch effectiveness.

Provide an understandable security report.

If a serious leak or tunnel failure is detected, apply the configured fail-closed policy and alert the user.

---

5. UNIFIED SECURITY MODES

Integrate the engines into four easy-to-understand user modes.

1. Everyday Protection

For normal internet usage.

- Secure VPN connection.
- Basic privacy protection.
- DNS protection.
- Connection monitoring.
- Adaptive gateway selection.

2. Fortress Mode

For public and unfamiliar networks.

- Strongest supported tunnel enforcement.
- Leak protection.
- Wi-Fi risk monitoring.
- Threat filtering.
- Restricted local-network access.
- Fail-closed protection.

3. Maximum Privacy

For users who want additional privacy controls.

- Privacy-focused gateway selection.
- Optional multi-hop.
- GeoShift controls.
- Enhanced leak monitoring.
- Strict connection policies.

4. Economy Mode

For users with limited data or unstable connectivity.

- Data usage monitoring.
- Efficient connection selection.
- Reduced unnecessary background activity.
- User-configurable data budgets.
- Efficient reconnection policies.

Modes must be integrated into one policy engine so that different features do not conflict.

---

6. TECHNICAL ARCHITECTURE

Use a modular architecture that can scale without creating unnecessary infrastructure costs.

Android application

Preferred initial stack:

- React.
- Vite.
- JavaScript/JSX.
- CSS.
- Ionic/Capacitor.
- Kotlin native Android integration.

Use native Android components for functionality that cannot reliably be implemented in JavaScript.

VPN engine

Investigate and integrate:

- WireGuard.
- WireGuard Android Tunnel library.
- Android VpnService.
- Native foreground VPN service.
- Android network callbacks.
- Android Always-on VPN integration where available.

The VPN must continue working when the application UI is closed.

The VPN must not depend on the user keeping a JavaScript page open.

Implement correct foreground-service lifecycle, notifications, permission handling, reconnect behavior and network transitions.

Backend

Preferred stack:

- Node.js.
- Express.
- MySQL.
- Redis.
- BullMQ.

Start with a modular monolith. Do not create unnecessary microservices at the beginning.

Suggested backend modules:

- Identity and authentication.
- Device management.
- Network orchestration.
- Gateway management.
- Subscription and billing.
- Intelligence engine.
- Privacy engine.
- ThreatSense.
- DataSense.
- PrivateSphere.
- GeoShift.
- Monitoring and administration.

Infrastructure

Use Linux-based VPN gateways.

Investigate:

- Ubuntu Server.
- WireGuard.
- IP forwarding.
- nftables.
- Secure routing.
- DNS resolvers such as Unbound.
- DNS filtering.
- Ansible provisioning.
- Prometheus.
- Grafana.

Use automated server provisioning and repeatable deployment procedures.

Architecture separation

Maintain two separate architectural layers.

CONTROL PLANE

Responsible for:

- User authentication.
- Device registration.
- Gateway discovery.
- VPN configuration generation.
- Public-key registration.
- Server allocation.
- Subscription validation.
- Billing.
- Policies.
- Gateway health.
- Administrative operations.

DATA PLANE

Responsible for:

- Encrypted VPN traffic.
- Packet forwarding.
- Routing.
- DNS resolution.
- Threat filtering.
- Multi-hop traffic.
- Private device networking.

CRITICAL: User internet traffic must never be routed through the Node.js API server.

The backend manages connections; dedicated VPN gateways carry user traffic.

---

7. SECURITY AND PRIVACY ARCHITECTURE

Security must be designed into the platform from the beginning.

Key management

- Generate private WireGuard keys on the user's device.
- Keep private keys on the device.
- Store public keys on the backend.
- Never transmit private keys to the API.
- Support device revocation.
- Rotate credentials where appropriate.
- Protect sensitive local configuration.
- Secure administrative access.

Data minimization

Do not collect or retain unnecessary:

- Browsing histories.
- Website destination histories.
- DNS histories.
- Packet contents.
- Personal location histories.

Store only what is necessary for authentication, billing, device management, service operation and security.

Minimize retention of connection metadata.

Make optional telemetry transparent and consent-based.

Infrastructure security

- Separate management and data networks.
- Restrict administrative interfaces.
- Use least-privilege accounts.
- Secure SSH access.
- Protect API credentials.
- Encrypt sensitive stored information.
- Validate payment webhooks.
- Apply rate limits.
- Monitor abnormal access.
- Maintain secure backups.
- Establish an incident-response process.

Honest security claims

Never describe NEXORA as:

- Hack-proof.
- Completely invisible to an ISP.
- Guaranteed anonymous.
- Capable of preventing every cyberattack.
- Able to protect a compromised device from every threat.

A VPN cannot independently prevent phishing, malicious applications, stolen passwords, compromised operating systems or every form of cyberattack.

Clearly explain what each protection does and does not cover.

---

8. GLOBAL SERVER INFRASTRUCTURE

The ambition is global coverage, but deployment must be financially responsible.

Do not launch dozens of expensive VPN servers before validating demand.

Start with three strategic regions:

1. Kenya — Africa.
2. Germany — Europe.
3. United States — North America.

Evaluate suitable VPS providers based on:

- Regional availability.
- Bandwidth allowances.
- Traffic overage charges.
- Network quality.
- IP reputation.
- DDoS protection.
- Server reliability.
- Acceptable-use policies.
- Price.

Potential future regions:

- Netherlands.
- United Kingdom.
- France.
- Canada.
- South Africa.
- Nigeria.
- Singapore.
- Japan.
- Australia.

Build the gateway architecture so additional countries can be introduced without redesigning the application.

Gateway intelligence

Every gateway should report:

- Availability.
- CPU usage.
- Memory usage.
- Network utilization.
- Active sessions.
- Bandwidth consumption.
- Latency measurements.
- Packet loss.
- Capacity status.

Use this information to select suitable gateways.

Never select a gateway based only on geographical distance.

---

9. DATABASE AND API DESIGN

Design a secure relational database.

Initial tables should include:

- vpn_users
- vpn_devices
- vpn_servers
- vpn_server_locations
- vpn_connections
- vpn_plans
- vpn_subscriptions
- vpn_usage
- vpn_payments
- vpn_server_health
- vpn_audit_logs
- network_profiles
- trusted_networks
- gateway_assignments
- rotation_policies
- private_networks
- private_network_members
- device_acl
- threat_feed_versions

Review these tables and introduce additional ones where technically necessary.

Avoid redundant data and unnecessary user tracking.

Initial API endpoints

Authentication:

- POST /api/v1/auth/register
- POST /api/v1/auth/login

Gateway management:

- GET /api/v1/servers
- GET /api/v1/servers/:id

Device management:

- POST /api/v1/devices/register
- GET /api/.... *(prompt ended here as received; continuation pending)*

---

## CONTINUATION (received 2026-12-08) — completes Section 9 and adds Sections 10–19

> The following was provided by the user as "PART 2/3 continuation, continuing from Section 9, without repeating the earlier sections." It completes Section 9 and supplies Sections 10–19. The truncated Section 9 stub above is preserved as originally received; this continuation is the authoritative completion.

# PART 2: NEXORA MASTER PROMPT — CONTINUATION

## 9. DATABASE AND API DESIGN

Design a secure, scalable relational database using MySQL.

### Initial database tables

Create and properly relate the following tables:

**User and identity management**
- `vpn_users`
- `vpn_devices`
- `device_public_keys`
- `user_sessions`
- `user_security_settings`

**VPN infrastructure**
- `vpn_servers`
- `vpn_server_locations`
- `vpn_connections`
- `vpn_server_health`
- `gateway_assignments`
- `gateway_capacity_metrics`

**Subscriptions and billing**
- `vpn_plans`
- `vpn_subscriptions`
- `vpn_payments`
- `vpn_usage`

**Network intelligence**
- `network_profiles`
- `trusted_networks`
- `rotation_policies`
- `connection_performance`
- `network_events`

**Security**
- `privacy_events`
- `threat_feed_versions`
- `security_audit_logs`
- `blocked_domains`

**Private networking**
- `private_networks`
- `private_network_members`
- `device_acl`
- `private_network_connections`

Review the schema and introduce additional tables where technically necessary.

Requirements:

1. Use proper primary and foreign keys.
2. Add appropriate indexes.
3. Prevent duplicate device registrations.
4. Maintain reliable subscription records.
5. Support device revocation.
6. Track gateway capacity.
7. Use database transactions for sensitive operations.
8. Implement appropriate data retention policies.
9. Avoid collecting unnecessary browsing information.
10. Design for future expansion without unnecessary complexity.

### API architecture

Use versioned REST APIs initially.

Suggested endpoints:

**Authentication**
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/refresh`

**Server discovery**
- `GET /api/v1/servers`
- `GET /api/v1/servers/:id`
- `GET /api/v1/servers/recommended`

**Device management**
- `POST /api/v1/devices/register`
- `GET /api/v1/devices`
- `DELETE /api/v1/devices/:id`

**VPN connections**
- `POST /api/v1/connections`
- `GET /api/v1/connections/status`
- `DELETE /api/v1/connections/:id`

**Network intelligence**
- `GET /api/v1/network/status`
- `GET /api/v1/network/recommendations`
- `POST /api/v1/network/preferences`

**Privacy and security**
- `GET /api/v1/security/status`
- `GET /api/v1/security/diagnostics`
- `GET /api/v1/security/events`

**Data management**
- `GET /api/v1/usage`
- `GET /api/v1/usage/summary`
- `POST /api/v1/usage/budget`

**GeoShift**
- `GET /api/v1/geoshift/locations`
- `POST /api/v1/geoshift/rotation`
- `GET /api/v1/geoshift/status`

**Subscriptions**
- `GET /api/v1/plans`
- `POST /api/v1/payments/initiate`
- `POST /api/v1/payments/webhook`
- `GET /api/v1/subscriptions/status`

These are starting points, not an instruction to expose every internal operation publicly.

All endpoints must implement appropriate authentication, authorization, validation, rate limiting and error handling.

Never expose private gateway management functions through public API endpoints.

---

## 10. GLOBAL SERVER INFRASTRUCTURE

NEXORA should eventually support users across multiple continents.

However, begin with a financially sustainable infrastructure.

### Initial deployment

Start with three strategic VPN gateway regions:

1. Kenya — Africa.
2. Germany — Europe.
3. United States — North America.

Use reliable Linux VPS infrastructure.

Evaluate providers such as:

- Hetzner.
- Vultr.
- DigitalOcean.

Compare actual regional availability, bandwidth allowances, overage costs, network quality, IP reputation, acceptable-use policies and server pricing before selecting a provider.

Do not assume that the cheapest VPS is necessarily the best VPN gateway.

### Infrastructure components

Deploy:

- A control-plane server.
- VPN gateway servers.
- MySQL database.
- Redis where needed.
- Monitoring infrastructure.
- Secure administrative access.
- Automated backups.

Keep the control plane separate from VPN traffic forwarding.

The API server must not become a proxy for users' internet traffic.

### Gateway monitoring

Each gateway should report:

- Availability.
- CPU utilization.
- Memory utilization.
- Network utilization.
- Active VPN sessions.
- Bandwidth consumption.
- Latency.
- Packet loss.
- Capacity status.

Use this information to make intelligent gateway-selection decisions.

### Future expansion

Potential future regions:

- Netherlands.
- United Kingdom.
- France.
- Canada.
- South Africa.
- Nigeria.
- Singapore.
- Japan.
- Australia.

Design the platform so adding a new region does not require rewriting the Android application.

### Cost control

Bandwidth is a major operating expense.

Implement:

- Per-user usage accounting.
- Gateway bandwidth monitoring.
- Capacity limits.
- Cost-per-GB reporting.
- Automated overload alerts.
- Server utilization reports.

Do not advertise unlimited bandwidth until infrastructure costs and capacity have been validated.

---

## 11. COMMERCIAL MODEL AND MONETIZATION

NEXORA is a commercial product.

Develop a sustainable subscription model that supports infrastructure costs while keeping essential security accessible.

### ESSENTIAL

- Secure VPN.
- Basic privacy checks.
- Standard gateway access.
- Basic data monitoring.
- Limited device allowance.

### PLUS

- Advanced gateway selection.
- Enhanced Privacy Guardian.
- GeoShift options.
- Advanced DataSense.
- More server locations.
- Additional devices.

### ULTRA

- Advanced privacy controls.
- Multi-hop where available.
- PrivateSphere.
- Advanced network intelligence.
- Enhanced connectivity capabilities.
- Higher device allowance.

### BUSINESS

- Centralized device management.
- Organization policies.
- Managed private networks.
- Device access controls.
- Administrative dashboard.
- Organization-level reporting.

These are proposed tiers. Final prices must be based on actual operating costs and market research.

### African market support

Prioritize:

- M-Pesa.
- Paystack.
- International payment options as the platform expands.

Payment requirements:

1. Secure payment initiation.
2. Verified server-side payment webhooks.
3. Idempotent payment processing.
4. Subscription entitlement management.
5. Renewal handling.
6. Failed-payment handling.
7. Cancellation support.
8. Payment history.
9. Refund handling where applicable.

Never activate a paid subscription solely because the client reports a successful payment.

Never monetize browsing histories or sell user traffic data.

---

## 12. APPLICATION DESIGN AND USER EXPERIENCE

Build a premium commercial networking application.

### Visual direction

- Dark premium interface.
- Restrained pink and electric-blue accents.
- Clean layouts.
- Smooth transitions.
- Strong visual hierarchy.
- Minimal unnecessary gradients.
- No excessive AI-themed decorations.
- No cluttered dashboards.

The interface must be understandable to ordinary users without sacrificing advanced functionality.

### Main navigation

Use four primary areas:

1. Home.
2. Network.
3. Security.
4. Profile.

### HOME

The home screen must immediately answer:

- Am I protected?
- Is my VPN connected?
- Which country am I connected through?
- How stable is my connection?
- Is my privacy protection working?
- How much data have I consumed?
- Are my trusted devices connected?

Display:

- Connection status.
- Selected gateway.
- Country.
- VPN protocol.
- Latency.
- Privacy status.
- Data consumption.
- Security alerts.

The connection button must reflect the real native VPN service state.

Never show Connected when the tunnel is not actually established.

### NETWORK

Include:

- Server locations.
- Gateway performance.
- Network conditions.
- GeoShift.
- Connection modes.
- PathFusion.
- Network DNA.
- Intelligent gateway recommendations.

### SECURITY

Include:

- Fortress Mode.
- Wi-Fi Shield.
- ISP Privacy Shield.
- ThreatSense.
- Leak Sentinel.
- Security diagnostics.
- Privacy reports.
- Security settings.

### PROFILE

Include:

- Account.
- Registered devices.
- Subscription.
- Data usage.
- Trusted networks.
- PrivateSphere.
- Settings.
- Support.
- Legal documents.
- Privacy policy.

All buttons, controls and settings must be connected to real functionality.

Do not build decorative controls that pretend to work.

---

# PART 3: NEXORA MASTER PROMPT — CONTINUATION

## 13. ADMINISTRATION AND MONITORING

Create a secure administrative dashboard for managing the platform.

Administrators should be able to manage:

- Users.
- Subscriptions.
- Registered devices.
- VPN gateways.
- Server locations.
- Gateway capacity.
- Connection statistics.
- Bandwidth consumption.
- Payments.
- Threat-feed versions.
- Service incidents.
- Security events.

### Gateway administration

Provide the ability to:

- Register new gateways.
- Update gateway configurations.
- Disable unhealthy gateways.
- Monitor gateway capacity.
- View active sessions.
- Monitor bandwidth.
- Check server health.
- Schedule maintenance.
- Revoke compromised gateway credentials.

### User administration

Provide:

- User account management.
- Subscription status.
- Device management.
- Account suspension.
- Device revocation.
- Payment history.
- Support information.

Do not expose browsing histories or unnecessary private user information to administrators.

### Administrative security

Implement:

- Strong authentication.
- Role-based access control.
- Secure administrative sessions.
- Audit logs.
- Rate limiting.
- Restricted network access.
- Protection against unauthorized administrative actions.

Create alerts for:

- Gateway failures.
- Abnormal bandwidth consumption.
- High CPU utilization.
- High memory utilization.
- Network congestion.
- Suspicious authentication attempts.
- Payment webhook failures.
- Threat-feed update failures.

---

## 14. AUTOMATIC UPDATES AND MAINTENANCE

Design a secure update system for application components, gateway configurations and threat intelligence.

Requirements:

1. Security updates receive the highest priority.
2. Verify updates before applying them.
3. Version gateway configurations.
4. Support rollback after failed updates.
5. Notify users about relevant changes.
6. Avoid unnecessary background downloads.
7. Provide recovery procedures.
8. Protect update infrastructure from unauthorized modification.
9. Never execute untrusted downloaded code.
10. Never use remote configuration to bypass Android platform security.

Threat feeds should be updated securely and periodically.

Gateway configuration updates must be authenticated and auditable.

---

## 15. TESTING AND VALIDATION

A VPN connection working successfully does not mean NEXORA is production-ready.

Create a comprehensive testing strategy.

### A. VPN functionality tests

Test:

- Successful connection.
- Disconnection.
- Reconnection.
- Application closure.
- Screen locking.
- Device restart.
- Wi-Fi disconnection.
- Wi-Fi-to-mobile-data transition.
- Mobile-data-to-Wi-Fi transition.
- Gateway failure.
- Server overload.

### B. Privacy tests

Test:

- IPv4 leaks.
- IPv6 leaks.
- DNS leaks.
- Public IP visibility.
- Tunnel interruption.
- Kill-switch effectiveness.
- Unexpected route changes.
- IP rotation.
- Multi-hop separation.

### C. Wi-Fi security tests

Test:

- Open Wi-Fi.
- Weakly secured Wi-Fi.
- Suspicious gateway changes.
- DNS manipulation scenarios.
- Captive portals.
- Simulated fake hotspots.
- Local-network exposure.
- Inbound connection attempts.

### D. Performance tests

Measure:

- Connection establishment time.
- Latency.
- Throughput.
- Packet loss.
- Gateway failover time.
- Concurrent users.
- Bandwidth consumption.
- Memory usage.
- Battery consumption.

### E. Security tests

Test:

- API authentication.
- Device authorization.
- Private-key handling.
- Unauthorized device access.
- Subscription manipulation.
- Gateway isolation.
- Administrative access.
- Payment webhook verification.
- Configuration tampering.

Produce measurable test results.

Do not claim a feature is production-ready until it has passed its relevant tests.

---

## 16. DEVELOPMENT ROADMAP

Implement NEXORA in controlled stages.

### PHASE 1: FOUNDATION

- Finalize system architecture.
- Establish the Android project.
- Establish the backend.
- Configure MySQL and Redis.
- Deploy the first VPN gateway.
- Configure WireGuard.
- Configure routing and firewall.
- Establish secure key generation.
- Connect an Android device successfully.

**Deliverable:** A working Android VPN connected to a real server.

### PHASE 2: NATIVE ANDROID VPN ENGINE

- Implement Kotlin VpnService integration.
- Integrate WireGuard.
- Implement foreground service.
- Implement VPN permission handling.
- Implement persistent connection notifications.
- Implement lifecycle management.
- Implement network-change handling.
- Implement reconnect behavior.
- Test Android background operation.

**Deliverable:** A reliable VPN that operates independently of the JavaScript interface.

### PHASE 3: CORE PRIVACY AND SECURITY

- Full-tunnel routing.
- Kill switch.
- DNS protection.
- IPv6 protection.
- Privacy Guardian.
- Leak Sentinel.
- Fortress Mode.
- Wi-Fi Shield.
- ISP Privacy Shield.

**Deliverable:** A tested privacy and security foundation.

### PHASE 4: GLOBAL GATEWAYS AND GEOSHIFT

- Deploy Kenya gateway.
- Deploy Germany gateway.
- Deploy United States gateway.
- Build gateway inventory.
- Build server health monitoring.
- Implement gateway selection.
- Implement IP rotation.
- Implement GeoShift.
- Test location changes.

**Deliverable:** Multi-region VPN infrastructure.

### PHASE 5: INTELLIGENCE

- Network DNA.
- Adaptive gateway selection.
- Network condition monitoring.
- Intelligent reconnection.
- DataSense.
- Economy Mode.
- ThreatSense.

**Deliverable:** Intelligent network management.

### PHASE 6: ADVANCED CONNECTIVITY

- PathFusion failover.
- Multi-hop routing.
- PrivateSphere.
- Trusted-device networking.
- Research and prototype true multipath connectivity.

**Deliverable:** Advanced networking capabilities.

### PHASE 7: COMMERCIALIZATION

- Subscription system.
- M-Pesa.
- Paystack.
- Device limits.
- Plan entitlements.
- Admin dashboard.
- Monitoring.
- Customer support.
- Legal documentation.
- Privacy policy.
- Production deployment.

**Deliverable:** Commercial beta.

### PHASE 8: GLOBAL SCALE

- Expand server regions.
- Improve gateway selection.
- Optimize infrastructure costs.
- Conduct independent security assessments.
- Improve multipath support.
- Expand supported platforms.
- Introduce business administration features.

**Deliverable:** Scalable global platform.

---

## 17. STRICT DEVELOPMENT RULES

Follow these requirements throughout the project.

1. Do not build fake functionality.
2. Do not use mock VPN connections in production.
3. Do not simulate successful security checks.
4. Do not display fabricated latency, speed or server capacity.
5. Do not claim a feature works before testing it.
6. Never route VPN user traffic through the Node.js API.
7. Never transmit private device keys to the backend.
8. Never collect browsing histories unnecessarily.
9. Never expose administrative endpoints.
10. Avoid unnecessary microservices.
11. Avoid expensive infrastructure without justification.
12. Do not promise unlimited bandwidth without capacity validation.
13. Never compromise VPN security to make the interface appear connected.
14. Never bypass captive portal authentication or network access controls.
15. Never disable security protections silently.
16. Do not leave non-functional buttons or settings.
17. Avoid unnecessary dependencies.
18. Do not break existing working functionality while implementing new features.
19. Use secure defaults.
20. Build automated tests alongside features.

Every feature must have:

- A defined purpose.
- A technical implementation.
- A security assessment.
- A user interface.
- Error handling.
- Privacy-conscious logging.
- Tests.
- Documentation.

---

## 18. HOW YOU MUST WORK AS THE AI DEVELOPMENT AGENT

You must work as a disciplined engineering team.

Do not attempt to generate the entire application in one response.

### STEP 1: ARCHITECTURE

First produce:

- Complete system architecture.
- Component relationships.
- Control-plane architecture.
- Data-plane architecture.
- Android architecture.
- VPN gateway architecture.
- Database schema.
- API specification.
- Security model.
- Deployment architecture.
- Infrastructure cost estimates.

Clearly distinguish proposed capabilities from implemented capabilities.

### STEP 2: TECHNICAL FEASIBILITY

Evaluate every major feature.

Identify:

- What can be implemented immediately.
- What requires native Android development.
- What requires dedicated server infrastructure.
- What requires new protocols.
- What has Android OS limitations.
- What is expensive.
- What requires research.
- What should be postponed.

Never pretend that every feature is equally straightforward.

### STEP 3: DEVELOPMENT PLAN

Break implementation into small, testable milestones.

For every milestone, specify:

- Files to create.
- Files to modify.
- Dependencies.
- Database changes.
- API changes.
- Android changes.
- Server changes.
- Security implications.
- Testing procedures.
- Completion criteria.

### STEP 4: IMPLEMENTATION

Implement one milestone at a time.

After each milestone:

1. Review the implementation.
2. Run tests.
3. Check for regressions.
4. Verify actual functionality.
5. Document configuration.
6. Report remaining problems.
7. Proceed when the milestone is sufficiently stable.

### STEP 5: PRODUCTION READINESS

Before commercial launch, verify:

- VPN reliability.
- Privacy protections.
- Server security.
- Payment security.
- Infrastructure capacity.
- Android background behavior.
- Battery consumption.
- Privacy policy.
- Terms of service.
- Operational recovery.
- Monitoring.
- Incident response.

---

## 19. FIRST TASK: BEGIN THE PROJECT PROPERLY

Start by producing a comprehensive technical blueprint for NEXORA.

Do not start by generating hundreds of lines of code.

Your first response must contain:

1. Finalized product architecture.
2. Recommended technology stack and reasons.
3. Complete system architecture diagram.
4. Control-plane and data-plane design.
5. Android VPN implementation approach.
6. VPN gateway deployment approach.
7. Database architecture.
8. API architecture.
9. Security and privacy architecture.
10. Global infrastructure strategy.
11. Feature dependency map.
12. Development milestones.
13. Estimated infrastructure costs with assumptions.
14. Technical risks and limitations.
15. Realistic commercial launch strategy.

Use sensible defaults for unresolved architectural decisions. Explicitly identify assumptions and explain alternatives.

Prioritize a reliable, secure and affordable working foundation before implementing advanced features.

**ULTIMATE OBJECTIVE**

Do not build another ordinary VPN application.

Build NEXORA: an intelligent, secure, privacy-conscious network platform capable of evolving into a global networking ecosystem.

Think like an engineering company building a long-term commercial infrastructure product, not a developer creating a basic VPN demo.

How to use it: Send the continuation immediately after Section 8 of the first prompt. The agent should receive Sections 1–19 in order before it begins the architecture work.
