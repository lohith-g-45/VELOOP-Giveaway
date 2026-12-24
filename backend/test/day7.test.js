import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.js'
import { debitEntryFee } from '../src/integrations/wallet/velooppWallet.adapter.js'
import { Giveaway } from '../src/models/Giveaway.js'
import { GiveawayWinner } from '../src/models/GiveawayWinner.js'
import { PrizeClaim } from '../src/models/PrizeClaim.js'

test('wallet integration remains unavailable unless a test mode is explicitly selected', async () => {
  process.env.NODE_ENV = 'test'
  delete process.env.TEST_WALLET_MODE
  await assert.rejects(
    debitEntryFee({
      userId: 'test-user',
      giveawayId: 'test-giveaway',
      currency: 'VEs',
      amount: 250,
      idempotencyKey: 'test-key',
    }),
    (error) => error.code === 'WALLET_UNAVAILABLE',
  )
})

test('test wallet adapter can confirm or reject only in test environment', async () => {
  process.env.NODE_ENV = 'test'
  process.env.TEST_WALLET_MODE = 'success'
  const confirmed = await debitEntryFee({
    userId: 'test-user',
    giveawayId: 'test-giveaway',
    currency: 'VEs',
    amount: 250,
    idempotencyKey: 'success-key',
  })
  assert.equal(confirmed.confirmed, true)
  assert.ok(confirmed.providerReference)

  process.env.TEST_WALLET_MODE = 'failure'
  await assert.rejects(
    debitEntryFee({
      userId: 'test-user',
      giveawayId: 'test-giveaway',
      currency: 'VEs',
      amount: 250,
      idempotencyKey: 'failure-key',
    }),
    (error) => error.code === 'WALLET_DEBIT_FAILED',
  )
  process.env.TEST_WALLET_MODE = 'success'
  const longKeyConfirmation = await debitEntryFee({
    userId: 'test-user',
    giveawayId: 'test-giveaway',
    currency: 'VEs',
    amount: 250,
    idempotencyKey: 'k'.repeat(200),
  })
  assert.ok(longKeyConfirmation.providerReference.length <= 200)
  delete process.env.TEST_WALLET_MODE
})

test('participation route rejects unauthenticated joins', async () => {
  const server = createApp().listen(0)
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/giveaways/507f1f77bcf86cd799439011/participate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    assert.equal(response.status, 401)
    assert.equal((await response.json()).error.code, 'LOGIN_REQUIRED')
  } finally {
    await new Promise((resolve, reject) => server.close(resolve))
  }
})

test('giveaway winner and claim relationships keep unique constraints', async () => {
  const winnerIndexes = GiveawayWinner.schema.indexes()
  assert.ok(winnerIndexes.some(([keys]) => keys.giveawayId === 1 && keys.prizeId === 1 && keys.userId === 1))

  const claim = new PrizeClaim({
    winnerId: '507f1f77bcf86cd799439011',
    giveawayId: '507f1f77bcf86cd799439012',
    userId: 'test-user',
  })
  await assert.doesNotReject(claim.validate())
})

test('giveaway fixture model requires a valid schedule and prize', async () => {
  const giveaway = new Giveaway({
    title: 'Day 7 Test',
    slug: 'day-7-test',
    description: 'Test',
    status: 'ACTIVE',
    startAt: new Date('2026-12-17T00:00:00Z'),
    endAt: new Date('2026-12-18T00:00:00Z'),
    prizes: [{
      name: 'Test Prize',
      prizeType: 'GIFT_CARD',
      entryCurrency: 'VEs',
      entryAmount: 300,
      winnerCount: 1,
    }],
  })
  await assert.doesNotReject(giveaway.validate())
})
