# Database Schema Documentation

## Giveaway

Stores event status, schedule, eligibility text, rules, embedded prizes, timestamps, and winner publication state.

## Embedded Prize

Each prize has name, description, physical/gift-card/digital type, `VEs|SVEs|Tokens` currency, server-controlled entry amount, winner count, position, and public reference.

## GiveawayParticipation

Unique compound index: `(userId, giveawayId)`. Stores confirmed, pending, failed, or reversed participation with entry fee snapshot and transaction link.

## GiveawayEntryTransaction

Stores user/giveaway, currency/amount snapshot, idempotency key, wallet provider reference, and `PENDING|SUCCESS|FAILED|REVERSED` status. Scoped replay index: `(userId, giveawayId, idempotencyKey)`.

## GiveawayWinner

Unique index: `(giveawayId, prizeId, userId)`. Stores masked public ID, selection method/reference, publication state, selection time, and optional claim deadline.

## PrizeClaim

Unique winner relationship, giveaway/user links, status, deadline/submission time, and a select-false encrypted PII field.

## FraudEvent and AuditLog

Fraud events store bounded risk scores, reason codes, and allow/flag/block/review actions. Audit logs preserve actor, action, target, result, request ID, and minimized details without secrets or PII.
