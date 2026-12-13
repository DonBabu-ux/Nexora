# Kenya Konnect — Virtual Location Report (Batch 3)

Date: 2026-12-13. A virtual location = traffic egressing via a real gateway
in that place. GPS coordinates never change; only the apparent public IP does.

## Implemented

- **Discovery**: Network screen lists real inventory with ownership labels,
  health (`agentOnline`, registration status, latest health sample, active
  peer count), country **search** (country/city/label substring filter),
  **favourites** (persisted locally), **recently used** (persisted on
  successful switch). No fake servers are ever rendered.
- **Selection**: tap a gateway (or country chip) → explicit `gatewayId`
  GeoShift. Backend re-validates eligibility+ownership at connect time.
- **Safe switching (make-before-break)**: provision new peer → agent ACTIVE →
  new config issued → client applies → old peer revoked after success.
  Failure leaves the old peer untouched. (Client-side tunnel rebuild gap
  during config application is inherent to WireGuard reconfiguration and is
  not hidden — packet proof needs hardware capture.)
- **Exit-IP verification** (Home): shortly after CONNECTED, the on-device
  probe observes the IPv4 egress (`api.ipify.org`) and geolocates it via
  `ipapi.co` (country/city), displayed as “geo-approx.” with verification
  time; failures show “unverified”. The internal WireGuard address is never
  shown as the public exit IP.
- **World map**: not shipped as a fake surface. Gateway density today is
  zero deployed units; a map over empty data would be decoration. The
  search/list UI is the honest location interface until gateways exist
  (map rendering with real markers is a later batch once inventory is real).

## Country verification status

No country is operational today (no deployed gateway). Countries become
connectable only via the enrollment/deployment checklist in
`KENYA_KONNECT_GLOBAL_GATEWAY_ARCHITECTURE.md`. Target-country list in the
Batch 3 brief is retained there as expansion targets, explicitly unclaimed.
