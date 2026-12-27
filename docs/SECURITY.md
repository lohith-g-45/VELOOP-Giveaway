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
- HttpOnly session cookies with expiry/revocation checks and CSRF token validation on state-changing requests.
- Stable CSRF tokens are HMAC-SHA-256 derived from the session identifier and its random token hash; `/auth/me` does not rotate or persist CSRF state.
- Login and registration require a short-lived pre-authentication cookie plus a domain-separated HMAC CSRF token. The cookie state is stored as a hash, consumed atomically once, and bound to the exact configured Origin.
- Password-recovery requests use the same pre-authentication CSRF mechanism. Recovery remains non-operational and does not claim email delivery.
- Cookie-authenticated state-changing browser requests require a matching Origin; test-bearer authentication remains isolated to `NODE_ENV=test`.
- Private admin, participation-history, and claim responses use `Cache-Control: no-store`.
- `CSRF_HMAC_SECRET` is a separate required base64-encoded 32-byte server secret. It must be provisioned consistently across backend instances and must never reuse the claim-encryption key.

The live provider contract, token verification, role claims, wallet semantics, claim key custody, and staging/production secrets remain VELOOP-controlled dependencies.
