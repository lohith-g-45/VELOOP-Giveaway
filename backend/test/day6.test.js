import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createApp } from '../src/app.js'
import { connectToDatabase } from '../src/config/database.js'
import { Giveaway } from '../src/models/Giveaway.js'
import { GiveawayParticipation } from '../src/models/GiveawayParticipation.js'
import { PrizeClaim } from '../src/models/PrizeClaim.js'

let server
let baseUrl

before(async () => {
  process.env.NODE_ENV = 'test'
  process.env.TEST_AUTH_TOKEN = 'day6-test-secret'
  server = createApp().listen(0)
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
  delete process.env.TEST_AUTH_TOKEN
})

test('missing MongoDB configuration uses health-only mode', async () => {
  assert.equal(await connectToDatabase(null), false)
})

test('Giveaway accepts a valid document and rejects invalid dates', async () => {
  const valid = new Giveaway({
    title: 'Test Giveaway',
    slug: 'test-giveaway',
    description: 'Test description',
    status: 'UPCOMING',
    startAt: new Date('2026-12-18T00:00:00Z'),
    endAt: new Date('2026-12-20T00:00:00Z'),
    prizes: [{
      name: 'Test Prize',
      prizeType: 'DIGITAL',
      entryCurrency: 'VEs',
      entryAmount: 100,
      winnerCount: 1,
    }],
  })
  await assert.doesNotReject(valid.validate())

  const invalid = new Giveaway({
    title: 'Invalid Schedule',
    slug: 'invalid-schedule',
    description: 'Invalid schedule test',
    startAt: new Date('2026-12-20T00:00:00Z'),
    endAt: new Date('2026-12-18T00:00:00Z'),
    prizes: [],
  })
  await assert.rejects(invalid.validate())
})

test('Prize validation rejects unsupported currencies and negative entry fees', async () => {
  const attributes = {
    title: 'Prize Validation',
    slug: 'prize-validation',
    description: 'Test',
    status: 'UPCOMING',
    startAt: new Date('2026-12-18T00:00:00Z'),
    endAt: new Date('2026-12-20T00:00:00Z'),
    prizes: [{
      name: 'Test Prize',
      prizeType: 'DIGITAL',
      entryCurrency: 'VEs',
      entryAmount: 100,
      winnerCount: 1,
    }],
  }
  const unsupportedCurrency = new Giveaway(attributes)
  unsupportedCurrency.prizes[0].entryCurrency = 'USD'
  await assert.rejects(unsupportedCurrency.validate())

  const negativeFee = new Giveaway(attributes)
  negativeFee.prizes[0].entryAmount = -1
  await assert.rejects(negativeFee.validate())
})

test('Participation and claim enforce required relationships and unique indexes', async () => {
  const indexKeys = Object.fromEntries(GiveawayParticipation.schema.indexes().map(([keys]) => [JSON.stringify(keys), keys]))
  assert.equal(indexKeys['{"userId":1,"giveawayId":1}'] !== undefined, true)

  const participation = new GiveawayParticipation({
    userId: 'test-user',
    giveawayId: '507f1f77bcf86cd799439011',
    prizeId: '507f1f77bcf86cd799439012',
    entryCurrency: 'VEs',
    entryAmount: 250,
  })
  await assert.doesNotReject(participation.validate())

  const claimWinnerIndex = PrizeClaim.schema.indexes().find(([keys]) => keys.winnerId === 1)
  assert.ok(claimWinnerIndex)
})

test('public giveaway routes validate input and report database unavailability', async () => {
  const invalidStatus = await fetch(`${baseUrl}/api/v1/giveaways?status=INVALID`)
  assert.equal(invalidStatus.status, 400)
  assert.equal((await invalidStatus.json()).error.code, 'INVALID_STATUS')

  const invalidId = await fetch(`${baseUrl}/api/v1/giveaways/not-an-id`)
  assert.equal(invalidId.status, 400)
  assert.equal((await invalidId.json()).error.code, 'INVALID_GIVEAWAY_ID')

  const disconnected = await fetch(`${baseUrl}/api/v1/giveaways`)
  assert.equal(disconnected.status, 503)
  assert.equal((await disconnected.json()).error.code, 'DATABASE_UNAVAILABLE')
})

test('administrative routes reject missing credentials', async () => {
  const response = await fetch(`${baseUrl}/api/v1/admin/giveaways`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(response.status, 401)
  assert.equal((await response.json()).error.code, 'LOGIN_REQUIRED')
})

test('administrative routes reject invalid test credentials', async () => {
  const response = await fetch(`${baseUrl}/api/v1/admin/giveaways`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer wrong-secret',
      'X-Test-User-Id': 'test-user',
      'X-Test-Roles': 'ADMIN',
    },
    body: '{}',
  })
  assert.equal(response.status, 401)
  assert.equal((await response.json()).error.code, 'INVALID_CREDENTIALS')
})

test('administrative routes reject valid non-admin test identity', async () => {
  const response = await fetch(`${baseUrl}/api/v1/admin/giveaways`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer day6-test-secret',
      'X-Test-User-Id': 'test-user',
      'X-Test-Roles': 'USER',
    },
    body: '{}',
  })
  assert.equal(response.status, 403)
  assert.equal((await response.json()).error.code, 'FORBIDDEN')
})

test('valid test administrator reaches database availability protection', async () => {
  const response = await fetch(`${baseUrl}/api/v1/admin/giveaways`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer day6-test-secret',
      'X-Test-User-Id': 'test-admin',
      'X-Test-Roles': 'ADMIN',
    },
    body: JSON.stringify({
      title: 'Test',
      slug: 'test',
      description: 'Test',
      startAt: '2026-12-18T00:00:00Z',
      endAt: '2026-12-20T00:00:00Z',
      prizes: [{
        name: 'Test Prize',
        prizeType: 'DIGITAL',
        entryCurrency: 'VEs',
        entryAmount: 100,
        winnerCount: 1,
      }],
    }),
  })
  assert.equal(response.status, 503)
  assert.equal((await response.json()).error.code, 'DATABASE_UNAVAILABLE')
})
