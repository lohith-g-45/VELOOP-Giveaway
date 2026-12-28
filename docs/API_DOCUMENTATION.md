# Final API Documentation

## Base URL

`http://localhost:3000/api/v1`

All successful responses use:

```json
{
  "data": {},
  "meta": {
    "requestId": "..."
  }
}
```

Errors use a safe `error.code`, friendly `error.message`, and request ID.

## Authentication and CSRF

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/csrf` | Obtain a short-lived pre-authentication CSRF token and HttpOnly state cookie before login or registration. |
| POST | `/auth/register` | Register with `X-CSRF-Token` from `/auth/csrf`. |
| POST | `/auth/login` | Log in with `X-CSRF-Token` from `/auth/csrf`. |
| GET | `/auth/me` | Return the authenticated user and stable session-bound CSRF token. |
| POST | `/auth/logout` | Revoke the current session; send its session-bound token in `X-CSRF-Token`. |
| POST | `/auth/forgot-password` | Pre-authentication-CSRF-protected recovery placeholder; no email is sent. |

The pre-authentication token is valid for one request and requires the configured frontend `Origin`. The authenticated session continues to use its separate HMAC-derived CSRF token.

## Public endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/giveaways` | Published giveaway list; optional `status=UPCOMING|ACTIVE|ENDED|ARCHIVED` |
| GET | `/giveaways/:giveawayId` | Giveaway detail by MongoDB ID |
| GET | `/giveaways/slug/:slug` | Giveaway detail by public slug |
| GET | `/giveaways/:giveawayId/winners` | Published public winner records; unpublished giveaways return an empty list |
| GET | `/giveaways/slug/:slug/winners` | Published public winner records by slug; unpublished giveaways return an empty list |

## Authenticated endpoints

Browser authentication uses the HttpOnly `app_session` cookie. State-changing requests must also send the session-bound `X-CSRF-Token` returned by `/auth/me`. The test-only bearer adapter is not available in production.

| Method | Path | Purpose |
|---|---|---|
| POST | `/giveaways/:giveawayId/participate` | Request participation during an ACTIVE giveaway; send `Idempotency-Key` for safe retries |
| GET | `/giveaways/:giveawayId/my-status` | Current user's participation status |
| GET | `/giveaways/participations/me?page=1&limit=20` | Current user's paginated participation history (maximum page size 50) |
| GET | `/giveaways/:giveawayId/my-claim` | Winner-only claim state |
| POST | `/giveaways/:giveawayId/claim` | Winner-only claim submission |
| POST | `/auth/forgot-password` | Pre-authentication-CSRF-protected recovery placeholder; no email is sent |

Participation accepts only giveaways whose stored status is `ACTIVE` and whose configured start/end dates include the current time. DRAFT records are not exposed; UPCOMING, ENDED, and ARCHIVED records cannot be joined. Prize type, configured currency, non-negative amount, and winner count are validated server-side. The unique user/giveaway index prevents a second participation; an idempotency key replays the prior result for that user and giveaway.

The participation response calls the configured amount/currency an illustrative `entryRequirement`; it does not claim that a payment or deduction occurred. No VELOOP wallet adapter is configured, so production requests fail with `WALLET_UNAVAILABLE` before creating participation or entry-transaction records. A successful response is possible only when an explicitly enabled test adapter confirms the isolated test request. Client-supplied balances, amounts, currencies, user IDs, or transaction references are ignored.

Participation history is scoped to the authenticated user and includes public giveaway/prize details, lifecycle and participation status, join date, and published winner status when available. The model does not track a separate entry count, so history does not invent one. Internal user IDs, transaction IDs, and private claim data are excluded.

## Admin endpoints

Admin routes require authentication and the `ADMIN` role.

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/giveaways` | Paginated, searchable giveaway listing with lifecycle statistics |
| GET | `/admin/giveaways/:giveawayId` | Load one giveaway for authenticated administrator editing |
| POST | `/admin/giveaways` | Create giveaway |
| PATCH | `/admin/giveaways/:giveawayId` | Update giveaway |
| POST | `/admin/giveaways/:giveawayId/prizes` | Add a prize |
| GET | `/admin/giveaways/:giveawayId/winners` | Review draft and published winner records |
| POST | `/admin/giveaways/:giveawayId/winners/draft` | Create private manual-administrator winner records |
| PATCH | `/admin/giveaways/:giveawayId/winners/publish` | Publish existing selected records once |
| POST | `/admin/giveaways/:giveawayId/winners` | Legacy combined publication endpoint; duplicate requests replay published winners only when identical |
| GET | `/admin/claims` | Paginated administrator claim review list |
| GET | `/admin/claims/:claimId` | Review claim status and decrypted PII; ADMIN only |
| PATCH | `/admin/claims/:claimId` | Transition claim status |

## Sensitive claim fields

- `GIFT_CARD` and `DIGITAL` prize claim types use `email` where applicable.
- `PHYSICAL` claims use `fullName`, `phone`, `address`, `city`, `state`, and `pinCode`.
- Claim values are encrypted at rest and excluded from public winner responses.
- Supported claim statuses include `NOT_SUBMITTED`, `SUBMITTED`, `PROCESSING`, `APPROVED`, `REJECTED`, `COMPLETED`, `FULFILLED`, and `EXPIRED`.
- `APPROVED` is not fulfilment. `FULFILLED` requires an authorized administrator to confirm that actual manual delivery or voucher handling occurred.

## Health

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | API liveness and database status |

VELOOP authentication and wallet configuration remain external and fail closed outside the test environment.
