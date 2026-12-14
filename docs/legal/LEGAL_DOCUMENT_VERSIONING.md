<!--
DRAFT — FOR QUALIFIED KENYAN ADVOCATE REVIEW BEFORE PUBLIC COMMERCIAL LAUNCH.
This document is a product-aligned draft based on the Kenya Konnect codebase as inspected.
It is NOT legal advice, NOT a certification, and NOT evidence of registration/compliance.
Unverified business details are marked [PLACEHOLDER].
-->
# Kenya Konnect Legal Document Versioning

## Current versions (draft)
- Terms and Conditions: **v1.0** — Effective [EFFECTIVE_DATE]
- Privacy Policy: **v1.0** — Effective [EFFECTIVE_DATE]
- Acceptable Use Guidelines: **v1.0** — Effective [EFFECTIVE_DATE]
- VPN Security & Transparency Notice: **v1.0** — Effective [EFFECTIVE_DATE]

## Rules
- Bump version on any material change; keep prior versions archived in git/history.
- Record user acceptance/acknowledgement with: user_id, document, version, accepted_at (UTC), locale/app_version, and method (explicit checkbox). Never preselect.
- Terms require explicit acceptance; Privacy requires clear presentation + acknowledgement (and explicit consent only where consent is the lawful basis for a specific optional processing).
- Do not erase historical acceptance rows when a new version is accepted (append-only).
- On material Terms change: notify users and require renewed acceptance where legally necessary.

## DB (implemented as additive migration 0014)
`legal_document_acceptances` stores append-only acceptance/acknowledgement records (see migration). Application must write a row per document/version accepted/acknowledged.

