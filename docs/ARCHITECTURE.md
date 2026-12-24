# Final Architecture

## Components

- React/Vite frontend with API integration and explicit demo fallback.
- Express 5 API with centralized request context, response, error, CORS, Helmet, and rate-limit middleware.
- Mongoose document models for giveaways, participations, entry transactions, winners, claims, fraud events, and audit logs.
- Provider-independent authentication and wallet adapters.
- Test-only authentication and wallet implementations guarded by `NODE_ENV=test`.

## Business boundary

MongoDB and server configuration are authoritative for giveaway lifecycle, prize configuration, fees, currencies, user participation, winner publication, and claim state. The frontend never substitutes fake API success or live balances.

## Transaction boundary

MongoDB `withTransaction` operations protect local participation, claim, winner, and audit records. External wallet debit is a distributed workflow: pending local records are created, the wallet is called with an idempotency key, and the local state is finalized or reconciled. This is not a claim of cross-system atomicity.

## Security boundary

Production authentication and wallet adapters fail closed. Claim PII is encrypted using AES-256-GCM and excluded by schema projections. Public winners expose masked identifiers only. Admin routes require test/admin role boundaries until VELOOP production identities are supplied.
