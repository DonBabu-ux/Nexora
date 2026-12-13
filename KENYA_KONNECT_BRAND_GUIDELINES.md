# Kenya Konnect — Brand Guidelines (Batch 1)

Date: 2026-12-13. Primary reference: master splash poster (Reference A).
This document is the single brand authority for Batch 2+ UI work.

## Identity

- **Product:** Kenya Konnect — global VPN & intelligent networking, Kenyan identity.
- **Emblem:** KK monogram inside a metallic-edged shield; Kenyan ribbon
  (black / white / red / white / green) integrated across the lower shield;
  restrained pink orbit ring. One emblem everywhere — launcher, splash,
  auth, Home, loading, About. Never redraw per-screen variants.
- **Wordmark:** “Kenya” white (dark bg) / navy (light bg) + “Konnect” vivid
  pink `#FF4F8B`. Modern sans, sentence case, balanced spacing.
- **Tagline:** `VPN • Secure • Global`
- **Splash line:** `Change Your IP. Access the World.`

## Colour

| Token | Value | Use |
|---|---|---|
| Midnight navy | `#050D1F` / `#070B14` | Splash + dark app background |
| Shield navy gradient | `#2B5EA8 → #12294D → #081831` | Emblem fill |
| Metallic edge | `#DCEAFF → #9FB8D8` | Shield outline |
| Brand pink | `#FF4F8B` | Konnect wordmark, orbit ring, primary brand accent |
| Electric blue | `#4C8DFF` (dark) / `#2F6BFF` (light) | Interactive accent (UI theme tokens) |
| Kenyan ribbon | `#111111 / #FFFFFF / #D43D2A / #FFFFFF / #19B765` | Emblem band + splash bottom accent only |

## Typography & voice

- Headlines: bold, tight, sentence case. Body: muted blue-grey on dark,
  slate on light. No all-caps shouting except the small tracked eyebrow labels.
- Honest voice: never claim anonymity/invisibility or unverified locations;
  geolocation is always “approximate”; unmeasured values show “—”.

## Usage rules

- Clear space around the emblem ≥ 25% of emblem width on all sides.
- Minimum emblem size: 24dp (navigation) — below that use the compact/mono variant.
- On light backgrounds use `wordmark-light-bg` (navy Kenya). On photography use
  the dark-bg lockup with scrim. Never place the colour emblem on busy imagery
  without the navy scrim used by SplashExperience.
- Do not stretch, recolour the ribbon order, remove the orbit on the primary
  emblem, or substitute the splash poster as the launcher icon.
- The master splash artwork is the permanent brand reference; dynamic splash
  alternatives must reuse the identical emblem/wordmark (enforced by the
  shared `BrandLogo` overlay in code).
