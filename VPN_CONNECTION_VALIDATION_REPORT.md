# VPN Connection Validation Report (Stage 2)

Date: 2026-12-13. **Result: CONDITIONAL — code-complete and mocked-green;
physical tunnel validation NOT performed (no device/VPS available here).**
No handshake, exit-IP, DNS, or IPv6 claim is made from this environment.

## Required sequence vs. implementation (all steps exist in code)

| # | Step | Implementation |
|---|---|---|
| 1–2 | Sign in; authenticated session | JWT login (device-bindable, U-5) + refresh rotation (Stage 1). |
| 3–4 | Device registration + PoP | M2: user-bound single-use nonce, Ed25519 signature over `nexora.device.register.v1:<userId>:<nonce>`, active-key uniqueness + revoked-key tombstones (`devices.service.js`). |
| 5–6 | Eligible gateway selection | Ownership-aware predicate + agent eligibility (status, WG key, active credential, heartbeat ≤120 s) in `servers.service.js`; connect re-checks credential + freshness. |
| 7 | Provisioning operation | Durable `gateway_operations` row + `gateway_peer_assignments` with generated unique slots; address allocation in transaction with deadlock retry. |
| 8–9 | Agent applies + acks | Pull-model agent validates envelope, applies via fixed-argv `wg set` (scoped sudo option), acks idempotently; sync reconciliation repairs drift; unknown peers never auto-deleted. |
| 10 | Config returned only after ACTIVE | `connections.service.js` waits for ack/sync ACTIVE; timeout → `503 PROVISIONING_TIMEOUT` (no config), failure → `502`. Template mode is labelled `NOT_PROVISIONED`. |
| 11 | VPN permission | `VpnService.prepare` via VpnModule activity-result flow (unchanged). |
| 12 | GoBackend establishes tunnel | `GoBackend.setState(UP)` in `NexoraVpnService.connectVpn`. |
| 13–15 | Real state + handshake evidence | `waitForHandshake` requires recent `latestHandshakeEpochMillis` **and** `rxBytes>0` within 15 s before CONNECTED; stats sampler exposes rx/tx/handshake to JS. |

## Evidence actually obtained

- Mocked end-to-end contract round-trips (M3): register → heartbeat →
  provision pull/apply/ack ACTIVE → sync → revoke → replay/wrong-secret/foreign-ack rejections.
- Unit suites: backend 26/26, gateway-agent 16/16 (incl. sudo argv shape, envelope rejection matrix).
- Kotlin compiles locally (BUILD SUCCESSFUL). No live `wg` mutation, no physical handshake, no traffic capture was possible here.

## What remains for full validation (runbook §8, unchanged)

Provision one KE VPS gateway per `docs/KE_GATEWAY_RUNBOOK.md`, deploy the
control plane reachable over HTTPS, install on a physical Android device, then
record: handshake timestamp + rx/tx growth, exit IP == gateway public IP,
DNS answers via gateway, explicit IPv6 policy outcome, disconnect→DOWN
confirmation, revocation→peer removal, restart/network-change recovery.
Until that evidence exists, “Connected” in the UI remains correct-by-construction
(handshake-gated) but the *deployment* is unproven — see
`KENYA_KONNECT_REMAINING_WORK.md`.
