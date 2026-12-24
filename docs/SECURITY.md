# Security Implementation

- Helmet security headers and restricted CORS origin allow-list.
- Payload limit of 32 KB for JSON and URL-encoded bodies.
- Request IDs for success, error, and audit correlation.
- Centralized safe error responses with no raw database or JavaScript leakage.
- API and sensitive-action rate limiting.
- Test-only credentials and wallet modes; production fails closed.
- Server-owned prize, fee, and currency validation.
- Compound unique participation index and scoped idempotency keys.
- Winner and claim authorization based on the authenticated identity and published winner record.
- AES-256-GCM claim PII encryption with key validation.
- Public winner projections exclude private claim and user fields.
- Admin role checks and mass-assignment restrictions on configuration routes.

The live provider contract, token verification, role claims, wallet semantics, claim key custody, and staging/production secrets remain VELOOP-controlled dependencies.
