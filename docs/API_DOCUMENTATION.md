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

## Public endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/giveaways` | Published giveaway list; optional `status=UPCOMING|ACTIVE|ENDED|ARCHIVED` |
| GET | `/giveaways/:giveawayId` | Giveaway detail by MongoDB ID |
| GET | `/giveaways/slug/:slug` | Giveaway detail by public slug |
| GET | `/giveaways/:giveawayId/winners` | Published public winner records |
| GET | `/giveaways/slug/:slug/winners` | Published public winner records by slug |

## Authenticated endpoints

Send `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/giveaways/:giveawayId/participate` | Confirm an entry; send `Idempotency-Key` for retries |
| GET | `/giveaways/:giveawayId/my-status` | Current user's participation status |
| GET | `/giveaways/participations/me` | Current user's participation history |
| GET | `/giveaways/:giveawayId/my-claim` | Winner-only claim state |
| POST | `/giveaways/:giveawayId/claim` | Winner-only claim submission |

Participation fees and currencies are derived from the server. Client-supplied wallet balances, fees, currencies and user IDs are ignored.

## Admin endpoints

Admin routes require authentication and the `ADMIN` role.

| Method | Path | Purpose |
|---|---|---|
| POST | `/admin/giveaways` | Create giveaway |
| PATCH | `/admin/giveaways/:giveawayId` | Update giveaway |
| POST | `/admin/giveaways/:giveawayId/prizes` | Add a prize |
| POST | `/admin/giveaways/:giveawayId/winners` | Publish validated winners |
| PATCH | `/admin/claims/:claimId` | Transition claim status |

## Sensitive claim fields

- `GIFT_CARD` and `DIGITAL` prize claim types use `email` where applicable.
- `PHYSICAL` claims use `fullName`, `phone`, `address`, `city`, `state`, and `pinCode`.
- Claim values are encrypted at rest and excluded from public winner responses.

## Health

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | API liveness and database status |

VELOOP authentication and wallet configuration remain external and fail closed outside the test environment.
