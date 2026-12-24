import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import express from 'express'
import { after, before, test } from 'node:test'
import { createApp } from '../src/app.js'
import { decryptClaimData, encryptClaimData } from '../src/integrations/claims/claimData.crypto.js'
import { assertWalletAvailable } from '../src/integrations/wallet/velooppWallet.adapter.js'
import { GiveawayEntryTransaction } from '../src/models/GiveawayEntryTransaction.js'
import { errorHandler } from '../src/middleware/errorHandler.js'
import { requestContext } from '../src/middleware/requestContext.js'

let server
let baseUrl

before(async () => {
  process.env.NODE_ENV = 'test'
  process.env.TEST_AUTH_TOKEN = 'day8-test-secret'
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
  delete process.env.TEST_WALLET_MODE
})

test('wallet availability is explicit and test modes are isolated to the test environment', () => {
  process.env.NODE_ENV = 'production'
  process.env.TEST_WALLET_MODE = 'success'
  assert.throws(() => assertWalletAvailable(), (error) => error.code === 'WALLET_UNAVAILABLE')

  process.env.NODE_ENV = 'test'
  assert.doesNotThrow(() => assertWalletAvailable())
  process.env.TEST_WALLET_MODE = 'unavailable'
  assert.throws(() => assertWalletAvailable(), (error) => error.code === 'WALLET_UNAVAILABLE')
  process.env.TEST_WALLET_MODE = 'success'
})

test('test credentials cannot authenticate outside the test environment', async () => {
  const originalNodeEnv = process.env.NODE_ENV
  const originalToken = process.env.TEST_AUTH_TOKEN
  try {
    process.env.NODE_ENV = 'production'
    process.env.TEST_AUTH_TOKEN = 'day8-test-secret'
    const response = await fetch(`${baseUrl}/api/v1/admin/giveaways`, {
      headers: {
        Authorization: 'Bearer day8-test-secret',
        'X-Test-User-Id': 'test-admin',
        'X-Test-Roles': 'ADMIN',
      },
    })
    assert.equal(response.status, 501)
    assert.equal((await response.json()).error.code, 'AUTH_NOT_CONFIGURED')
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalNodeEnv
    if (originalToken === undefined) delete process.env.TEST_AUTH_TOKEN
    else process.env.TEST_AUTH_TOKEN = originalToken
  }
})

test('idempotency keys are unique within their authenticated user and giveaway scope', () => {
  const index = GiveawayEntryTransaction.schema.indexes().find(([keys]) =>
    keys.userId === 1 && keys.giveawayId === 1 && keys.idempotencyKey === 1)
  assert.ok(index)
  assert.equal(index[1].unique, true)
  assert.deepEqual(index[1].partialFilterExpression, { idempotencyKey: { $type: 'string' } })
})

test('claim data is authenticated-encrypted and requires a configured server key', () => {
  const originalKey = process.env.CLAIM_DATA_ENCRYPTION_KEY
  try {
    delete process.env.CLAIM_DATA_ENCRYPTION_KEY
    assert.throws(
      () => encryptClaimData({ email: 'winner@example.test' }),
      (error) => error.code === 'CLAIM_STORAGE_UNAVAILABLE',
    )

    process.env.CLAIM_DATA_ENCRYPTION_KEY = randomBytes(32).toString('base64')
    const encrypted = encryptClaimData({ email: 'winner@example.test' })
    assert.equal(encrypted.algorithm, 'aes-256-gcm')
    assert.equal('email' in encrypted, false)
    assert.deepEqual(decryptClaimData(encrypted), { email: 'winner@example.test' })

    const tampered = { ...encrypted, ciphertext: randomBytes(32).toString('base64') }
    assert.throws(() => decryptClaimData(tampered))
  } finally {
    if (originalKey === undefined) delete process.env.CLAIM_DATA_ENCRYPTION_KEY
    else process.env.CLAIM_DATA_ENCRYPTION_KEY = originalKey
  }
})

test('winner publication flags cannot be supplied through giveaway configuration', async () => {
  const response = await fetch(`${baseUrl}/api/v1/admin/giveaways`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer day8-test-secret',
      'X-Test-User-Id': 'test-admin',
      'X-Test-Roles': 'ADMIN',
    },
    body: JSON.stringify({
      title: 'Unfinalized Giveaway',
      slug: 'unfinalized-giveaway',
      description: 'Test',
      startAt: '2026-12-18T00:00:00Z',
      endAt: '2026-12-20T00:00:00Z',
      winnersPublished: true,
      prizes: [{
        name: 'Test Prize',
        prizeType: 'DIGITAL',
        entryCurrency: 'VEs',
        entryAmount: 100,
        winnerCount: 1,
      }],
    }),
  })

  assert.equal(response.status, 422)
  assert.equal((await response.json()).error.code, 'INVALID_GIVEAWAY')
})

test('winner publication requires a non-empty validated result before database work', async () => {
  const response = await fetch(`${baseUrl}/api/v1/admin/giveaways/507f1f77bcf86cd799439011/winners`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer day8-test-secret',
      'X-Test-User-Id': 'test-admin',
      'X-Test-Roles': 'ADMIN',
    },
    body: JSON.stringify({ winners: [], selectionMethod: 'approved-process' }),
  })
  assert.equal(response.status, 422)
  assert.equal((await response.json()).error.code, 'INVALID_WINNER_PAYLOAD')
})

test('winner publication rejects display IDs that expose too much unmasked text', async () => {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer day8-test-secret',
    'X-Test-User-Id': 'test-admin',
    'X-Test-Roles': 'ADMIN',
  }
  const endpoint = `${baseUrl}/api/v1/admin/giveaways/507f1f77bcf86cd799439011/winners`
  const payload = {
    selectionMethod: 'approved-process',
    winners: [{
      userId: 'test-winner',
      prizeId: '507f1f77bcf86cd799439012',
      publicDisplayId: 'winner@example.test********',
    }],
  }
  const unsafeResponse = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })

  assert.equal(unsafeResponse.status, 422)
  assert.equal((await unsafeResponse.json()).error.code, 'INVALID_WINNER_PAYLOAD')

  payload.winners[0].publicDisplayId = 'VE****82'
  const maskedResponse = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
  assert.equal(maskedResponse.status, 503)
  assert.equal((await maskedResponse.json()).error.code, 'DATABASE_UNAVAILABLE')
})

test('claim status administration requires authentication and rejects invalid transitions', async () => {
  const claimId = '507f1f77bcf86cd799439011'
  const anonymous = await fetch(`${baseUrl}/api/v1/admin/claims/${claimId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'COMPLETED' }),
  })
  assert.equal(anonymous.status, 401)
  assert.equal((await anonymous.json()).error.code, 'LOGIN_REQUIRED')

  const invalid = await fetch(`${baseUrl}/api/v1/admin/claims/${claimId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer day8-test-secret',
      'X-Test-User-Id': 'test-admin',
      'X-Test-Roles': 'ADMIN',
    },
    body: JSON.stringify({ status: 'NOT_A_STATUS' }),
  })
  assert.equal(invalid.status, 422)
  assert.equal((await invalid.json()).error.code, 'INVALID_CLAIM')
})

test('claim status cannot be accessed without an authenticated winner identity', async () => {
  const response = await fetch(`${baseUrl}/api/v1/giveaways/507f1f77bcf86cd799439011/my-claim`)
  assert.equal(response.status, 401)
  assert.equal((await response.json()).error.code, 'LOGIN_REQUIRED')
})

test('per-giveaway participation status is authenticated and validates IDs', async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/v1/giveaways/507f1f77bcf86cd799439011/my-status`)
  assert.equal(unauthenticated.status, 401)
  assert.equal((await unauthenticated.json()).error.code, 'LOGIN_REQUIRED')

  const invalidId = await fetch(`${baseUrl}/api/v1/giveaways/not-an-id/my-status`, {
    headers: {
      Authorization: 'Bearer day8-test-secret',
      'X-Test-User-Id': 'test-user',
    },
  })
  assert.equal(invalidId.status, 400)
  assert.equal((await invalidId.json()).error.code, 'INVALID_GIVEAWAY_ID')

  const invalidParticipationId = await fetch(`${baseUrl}/api/v1/giveaways/not-an-id/participate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer day8-test-secret',
      'X-Test-User-Id': 'test-user',
    },
    body: '{}',
  })
  assert.equal(invalidParticipationId.status, 400)
  assert.equal((await invalidParticipationId.json()).error.code, 'INVALID_GIVEAWAY_ID')
})

test('sensitive participation routes have a tighter rate limit', async () => {
  let response
  for (let request = 0; request < 11; request += 1) {
    response = await fetch(`${baseUrl}/api/v1/giveaways/507f1f77bcf86cd799439011/participate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
  }
  assert.equal(response.status, 429)
  assert.equal((await response.json()).error.code, 'RATE_LIMITED')
})

test('CORS permits the idempotency header required by browser participation requests', async () => {
  const response = await fetch(`${baseUrl}/api/v1/giveaways/507f1f77bcf86cd799439011/participate`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,authorization,idempotency-key',
    },
  })
  assert.equal(response.status, 204)
  assert.match(response.headers.get('access-control-allow-headers'), /Idempotency-Key/i)
})

test('duplicate-key storage errors are returned as safe conflict responses', async () => {
  const app = express()
  app.use(requestContext)
  app.get('/duplicate', (req, res, next) => next({ code: 11000, name: 'MongoServerError' }))
  app.use(errorHandler)
  const errorServer = app.listen(0)
  await new Promise((resolve, reject) => {
    errorServer.once('listening', resolve)
    errorServer.once('error', reject)
  })

  try {
    const response = await fetch(`http://127.0.0.1:${errorServer.address().port}/duplicate`)
    const body = await response.json()
    assert.equal(response.status, 409)
    assert.equal(body.error.code, 'DUPLICATE_RESOURCE')
    assert.equal(body.error.message.includes('MongoServerError'), false)
  } finally {
    await new Promise((resolve, reject) => {
      errorServer.close((error) => error ? reject(error) : resolve())
    })
  }
})

test('unsupported MongoDB transactions fail with a safe availability response', async () => {
  const app = express()
  app.use(requestContext)
  app.get('/transaction-unavailable', (req, res, next) => next({ code: 20, name: 'MongoServerError' }))
  app.use(errorHandler)
  const errorServer = app.listen(0)
  await new Promise((resolve, reject) => {
    errorServer.once('listening', resolve)
    errorServer.once('error', reject)
  })

  try {
    const response = await fetch(`http://127.0.0.1:${errorServer.address().port}/transaction-unavailable`)
    const body = await response.json()
    assert.equal(response.status, 503)
    assert.equal(body.error.code, 'DATABASE_TRANSACTIONS_UNAVAILABLE')
    assert.equal(body.error.message.includes('MongoServerError'), false)
  } finally {
    await new Promise((resolve, reject) => {
      errorServer.close((error) => error ? reject(error) : resolve())
    })
  }
})
