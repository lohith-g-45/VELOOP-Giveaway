# VELOOP Integration Checklist

## Purpose

Every item below is blocked until the VELOOP team supplies an official contract or approved access. This repository does not infer providers, fabricate credentials, or enable live success behavior.

## Authentication
Provide token/session verification, issuer/audience or public-key details, expiry/revocation/refresh behavior, canonical user ID claim and account eligibility rules.

- Staging users and approved test credentials
- Canonical user ID format and cross-service merge behavior
- Production role claims and least-privilege admin provisioning

## Staging and acceptance

- Authentication success, invalid, expired and revoked token tests
- Admin allow/deny role matrix
- Real winner and claim identities

## Wallet
Provide balance, debit, pending/confirmed/failed/ambiguous status, idempotency, timeout, reversal/refund, reconciliation, currency precision and sandbox contracts.

- Supported currency catalog and final fee table
- Idempotency key scope and replay window
- Status lookup, timeout and reconciliation ownership
- Staging wallet and account evidence

## Database
Provide staging/production URI, replica-set or `mongos` topology, network access, backup/retention policy and deployment permissions.

- Successful MongoDB transaction/concurrency test
- Standalone MongoDB may support health checks but not business transactions

## Winner selection
Provide approved randomness/selection policy, eligibility snapshot, approver, rerun/correction handling, audit requirements, dispute process and claim deadline policy.

- No selection algorithm is invented or claimed live

## Fulfillment
Provide physical shipping, digital/gift-card generation, email delivery, provider credentials, retry policy, key custody, retention, and completed/delivered status evidence.

- Approved claim fields and consent
- Approved deadlines and expiry policy
- Shipping/voucher/email provider and staging evidence

## Release
Provide approved Terms, Privacy and Support copy/URLs, domain/hosting, monitoring, production secrets, release approval and rollback owner.

- Hosting, exact CORS origins and TLS
- Secret manager and key rotation
- Shared rate-limit/proxy topology if multi-instance
- Written production launch approval
