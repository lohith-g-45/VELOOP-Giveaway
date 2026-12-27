import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attachParticipationCounts } from '../src/routes/giveaway.routes.js'
import { resolveParticipationReplay } from '../src/routes/participation.routes.js'
import { canPublishWinners } from '../src/routes/admin.giveaway.routes.js'
import { ApiError } from '../src/utils/apiError.js'
import { deriveGiveawayStatus } from '../src/utils/lifecycle.js'

test('public giveaway summaries include confirmed counts and default empty counts to zero', () => {
  const giveaways = [
    { _id: 'giveaway-one', title: 'First' },
    { _id: 'giveaway-two', title: 'Second' },
  ]

  assert.deepEqual(
    attachParticipationCounts(giveaways, [{ _id: 'giveaway-one', count: 4 }]),
    [
      { _id: 'giveaway-one', title: 'First', participantCount: 4 },
      { _id: 'giveaway-two', title: 'Second', participantCount: 0 },
    ],
  )
})

test('participation idempotency replays illustrative entry configuration and rejects key reuse for another prize', () => {
  const transaction = {
    _id: 'transaction-one',
    giveawayId: 'giveaway-one',
    currency: 'SVEs',
    amount: 275,
    status: 'SUCCESS',
  }
  const participation = {
    _id: 'participation-one',
    prizeId: 'prize-one',
    status: 'CONFIRMED',
  }

  assert.deepEqual(
    resolveParticipationReplay(transaction, participation, 'prize-one'),
    {
      participationId: 'participation-one',
      giveawayId: 'giveaway-one',
      status: 'CONFIRMED',
      entryRequirement: { currency: 'SVEs', amount: 275, illustrative: true },
    },
  )

  assert.throws(
    () => resolveParticipationReplay(transaction, participation, 'prize-two'),
    (error) => error instanceof ApiError && error.code === 'IDEMPOTENCY_KEY_REUSED',
  )
  assert.throws(
    () => resolveParticipationReplay(
      { ...transaction, status: 'PENDING' },
      participation,
      'prize-one',
    ),
    (error) => error instanceof ApiError && error.code === 'WALLET_CONFIRMATION_PENDING',
  )
})

test('winner publication requires both an ended lifecycle state and a passed schedule', () => {
  const futureEnd = new Date('2026-12-25T00:00:00Z')
  const pastEnd = new Date('2026-12-23T00:00:00Z')
  const now = new Date('2026-12-24T00:00:00Z').getTime()

  assert.equal(canPublishWinners({ status: 'ARCHIVED', endAt: futureEnd }, now), false)
  assert.equal(canPublishWinners({ status: 'ACTIVE', endAt: pastEnd }, now), false)
  assert.equal(canPublishWinners({ status: 'ENDED', endAt: pastEnd }, now), true)
})

test('server lifecycle derives upcoming, active, and ended states from schedule', () => {
  const now = new Date('2026-12-24T12:00:00Z')
  const upcoming = {
    status: 'UPCOMING',
    startAt: new Date('2026-12-25T12:00:00Z'),
    endAt: new Date('2026-12-26T12:00:00Z'),
  }
  const active = {
    status: 'UPCOMING',
    startAt: new Date('2026-12-23T12:00:00Z'),
    endAt: new Date('2026-12-25T12:00:00Z'),
  }
  const ended = {
    status: 'ACTIVE',
    startAt: new Date('2026-12-20T12:00:00Z'),
    endAt: new Date('2026-12-22T12:00:00Z'),
  }

  assert.equal(deriveGiveawayStatus(upcoming, now), 'UPCOMING')
  assert.equal(deriveGiveawayStatus(active, now), 'ACTIVE')
  assert.equal(deriveGiveawayStatus(ended, now), 'ENDED')
  assert.equal(deriveGiveawayStatus({ status: 'ARCHIVED', startAt: null, endAt: null }, now), 'ARCHIVED')
})
