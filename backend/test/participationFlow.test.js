import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import mongoose from 'mongoose'
import { config } from '../src/config/env.js'
import { createApp } from '../src/app.js'
import { csrfProtection } from '../src/middleware/csrfProtection.js'
import { createCsrfToken } from '../src/services/sessionAuth.js'
import { Giveaway } from '../src/models/Giveaway.js'
import { GiveawayEntryTransaction } from '../src/models/GiveawayEntryTransaction.js'
import { GiveawayParticipation } from '../src/models/GiveawayParticipation.js'
import { GiveawayWinner } from '../src/models/GiveawayWinner.js'
import { AuditLog } from '../src/models/AuditLog.js'
import {
  assertGiveawayAcceptsParticipation,
  assertValidPrizeConfiguration,
  parseParticipationHistoryPagination,
  resolveParticipationReplay,
  validateParticipationRequest,
} from '../src/routes/participation.routes.js'
import { ApiError } from '../src/utils/apiError.js'

const authToken = 'phase-six-test-only-token'
const originalEnvironment = {}

before(() => {
  for (const key of ['NODE_ENV', 'TEST_AUTH_TOKEN', 'TEST_WALLET_MODE']) {
    originalEnvironment[key] = process.env[key]
  }
  process.env.NODE_ENV = 'test'
  process.env.TEST_AUTH_TOKEN = authToken
})

after(() => {
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

function activeGiveaway() {
  return new Giveaway({
    title: 'Isolated participation test',
    slug: `phase-six-${new mongoose.Types.ObjectId()}`,
    description: 'An in-memory test fixture; it is never saved to MongoDB.',
    status: 'ACTIVE',
    startAt: new Date(Date.now() - 60_000),
    endAt: new Date(Date.now() + 60_000),
    prizes: [{
      name: 'Test prize',
      prizeType: 'DIGITAL',
      entryCurrency: 'VEs',
      entryAmount: 25,
      winnerCount: 1,
    }],
  })
}

function authHeaders(userId = 'phase-six-user') {
  return {
    Authorization: `Bearer ${authToken}`,
    'X-Test-User-Id': userId,
    'Content-Type': 'application/json',
  }
}

async function startServer(t) {
  const server = createApp().listen(0)
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  }))
  return `http://127.0.0.1:${server.address().port}`
}

function useDatabaseState(t) {
  const previousState = mongoose.connection.readyState
  mongoose.connection.readyState = 1
  t.after(() => { mongoose.connection.readyState = previousState })
}

function makeQuery(resolveValue) {
  return {
    session: async () => resolveValue(),
    then: (resolve, reject) => Promise.resolve(resolveValue()).then(resolve, reject),
  }
}

function mockParticipationDatabase(t, giveaway, { failAudit = false } = {}) {
  const transactions = []
  const participations = []
  const auditRecords = []
  const reservations = new Map()
  let nextSessionId = 0

  t.mock.method(Giveaway, 'findById', async () => giveaway)
  t.mock.method(GiveawayParticipation, 'findOne', async (filter) => participations.find(
    (item) => item.userId === filter.userId && String(item.giveawayId) === String(filter.giveawayId),
  ) || null)
  t.mock.method(GiveawayEntryTransaction, 'findOne', async (filter) => transactions.find(
    (item) => item.idempotencyKey === filter.idempotencyKey
      && item.userId === filter.userId
      && String(item.giveawayId) === String(filter.giveawayId),
  ) || null)
  t.mock.method(GiveawayEntryTransaction, 'findById', (id) => makeQuery(
    () => transactions.find((item) => String(item._id) === String(id)) || null,
  ))
  t.mock.method(GiveawayParticipation, 'findById', (id) => makeQuery(
    () => participations.find((item) => String(item._id) === String(id)) || null,
  ))
  t.mock.method(GiveawayEntryTransaction, 'create', async (documents, { session }) => {
    const record = {
      ...documents[0],
      _id: new mongoose.Types.ObjectId(),
      save: async () => {},
    }
    session.stagedTransactions.push(record)
    return [record]
  })
  t.mock.method(GiveawayParticipation, 'create', async (documents, { session }) => {
    const record = {
      ...documents[0],
      _id: new mongoose.Types.ObjectId(),
      save: async () => {},
    }
    const key = `${record.userId}:${record.giveawayId}`
    if (reservations.has(key) || participations.some(
      (item) => item.userId === record.userId && String(item.giveawayId) === String(record.giveawayId),
    )) {
      throw Object.assign(new Error('duplicate key'), { code: 11000 })
    }
    reservations.set(key, session)
    session.reservedKeys.push(key)
    session.stagedParticipations.push(record)
    return [record]
  })
  t.mock.method(AuditLog, 'create', async (documents, { session } = {}) => {
    if (failAudit) throw new Error('test-only transaction failure')
    if (session) session.stagedAuditRecords.push(...documents)
    else auditRecords.push(...documents)
  })
  t.mock.method(mongoose, 'startSession', async () => {
    const session = {
      id: ++nextSessionId,
      stagedTransactions: [],
      stagedParticipations: [],
      stagedAuditRecords: [],
      reservedKeys: [],
      withTransaction: async (callback) => {
        try {
          const result = await callback()
          transactions.push(...session.stagedTransactions)
          participations.push(...session.stagedParticipations)
          auditRecords.push(...session.stagedAuditRecords)
          return result
        } catch (error) {
          for (const key of session.reservedKeys) {
            if (reservations.get(key) === session) reservations.delete(key)
          }
          throw error
        }
      },
      endSession: async () => {},
    }
    return session
  })

  return { transactions, participations, auditRecords }
}

async function postParticipation(baseUrl, giveaway, { userId = 'phase-six-user', key, body = {} } = {}) {
  return fetch(`${baseUrl}/api/v1/giveaways/${giveaway._id}/participate`, {
    method: 'POST',
    headers: {
      ...authHeaders(userId),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: JSON.stringify(body),
  })
}

test('CSRF middleware rejects missing, malformed, and wrong-origin session requests', async () => {
  const session = {
    _id: new mongoose.Types.ObjectId(),
    tokenHash: 'a'.repeat(64),
  }
  const validToken = createCsrfToken(session)
  async function check({ token, origin = config.frontendUrl } = {}) {
    return new Promise((resolve) => {
      csrfProtection({
        method: 'POST',
        get: (name) => ({
          Origin: origin,
          'X-CSRF-Token': token,
        })[name],
        cookies: { app_session: 'session-present' },
        auth: { session },
      }, {}, (error) => resolve(error || null))
    })
  }

  assert.equal((await check({ token: validToken })), null)
  assert.equal((await check()).code, 'CSRF_INVALID')
  assert.equal((await check({ token: validToken, origin: null })).code, 'CSRF_INVALID')
  assert.equal((await check({ token: 'malformed' })).code, 'CSRF_INVALID')
  assert.equal((await check({ token: validToken, origin: 'https://unapproved.example' })).code, 'CSRF_INVALID')
})

test('participation request, prize, schedule, and pagination validators reject malformed values', () => {
  assert.deepEqual(validateParticipationRequest({ prizeId: 'prize-id' }, ' retry-1 '), {
    prizeId: 'prize-id',
    idempotencyKey: 'retry-1',
  })
  assert.throws(() => validateParticipationRequest({ userId: 'forged' }), (error) => error.code === 'INVALID_PARTICIPATION_REQUEST')
  assert.throws(() => validateParticipationRequest([], undefined), (error) => error.code === 'INVALID_PARTICIPATION_REQUEST')
  assert.throws(() => validateParticipationRequest({}, ' '), (error) => error.code === 'INVALID_IDEMPOTENCY_KEY')
  assert.throws(() => validateParticipationRequest({}, 'x'.repeat(201)), (error) => error.code === 'INVALID_IDEMPOTENCY_KEY')
  assert.throws(() => assertValidPrizeConfiguration({ name: 'Prize', prizeType: 'DIGITAL', entryCurrency: 'USD', entryAmount: 1, winnerCount: 1 }), (error) => error.code === 'INVALID_PRIZE_CONFIGURATION')
  assert.throws(() => assertValidPrizeConfiguration({ name: 'Prize', prizeType: 'DIGITAL', entryCurrency: 'VEs', entryAmount: -1, winnerCount: 1 }), (error) => error.code === 'INVALID_PRIZE_CONFIGURATION')
  assert.throws(() => assertValidPrizeConfiguration({ name: 'Prize', prizeType: 'DIGITAL', entryCurrency: 'VEs', entryAmount: 1, winnerCount: 0 }), (error) => error.code === 'INVALID_PRIZE_CONFIGURATION')
  assert.deepEqual(parseParticipationHistoryPagination({ page: '2', limit: '10' }), { page: 2, limit: 10 })
  assert.throws(() => parseParticipationHistoryPagination({ page: '0' }), (error) => error.code === 'INVALID_PAGINATION')
  assert.throws(() => parseParticipationHistoryPagination({ limit: '51' }), (error) => error.code === 'INVALID_PAGINATION')
})

test('only stored ACTIVE giveaways within a valid schedule accept participation', () => {
  const now = new Date('2026-12-28T00:00:00Z')
  const active = { status: 'ACTIVE', startAt: new Date(now.getTime() - 1000), endAt: new Date(now.getTime() + 1000) }
  assert.doesNotThrow(() => assertGiveawayAcceptsParticipation(active, now))
  for (const status of ['UPCOMING', 'ENDED', 'ARCHIVED']) {
    assert.throws(() => assertGiveawayAcceptsParticipation({ ...active, status }, now), (error) => error.code === 'GIVEAWAY_NOT_ACTIVE')
  }
  assert.throws(() => assertGiveawayAcceptsParticipation({ ...active, status: 'DRAFT' }, now), (error) => error.code === 'GIVEAWAY_NOT_FOUND')
  assert.throws(() => assertGiveawayAcceptsParticipation({
    ...active,
    startAt: new Date(now.getTime() + 1000),
    endAt: new Date(now.getTime() + 2000),
  }, now), (error) => error.code === 'GIVEAWAY_NOT_ACTIVE')
  assert.throws(() => assertGiveawayAcceptsParticipation({ ...active, endAt: new Date(now.getTime() - 500) }, now), (error) => error.code === 'GIVEAWAY_ENDED')
  assert.throws(() => assertGiveawayAcceptsParticipation({ ...active, endAt: active.startAt }, now), (error) => error.code === 'INVALID_GIVEAWAY_CONFIGURATION')
})

test('participation API requires authentication and validates giveaway IDs before database access', async (t) => {
  const baseUrl = await startServer(t)
  const unauthenticated = await fetch(`${baseUrl}/api/v1/giveaways/507f1f77bcf86cd799439011/participate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(unauthenticated.status, 401)

  const invalid = await fetch(`${baseUrl}/api/v1/giveaways/not-an-id/participate`, {
    method: 'POST',
    headers: authHeaders(),
    body: '{}',
  })
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error.code, 'INVALID_GIVEAWAY_ID')
})

test('missing and unpublished giveaways are not eligible for participation', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const giveaway = activeGiveaway()
  t.mock.method(Giveaway, 'findById', async (id) => (
    String(id) === '507f1f77bcf86cd799439011'
      ? null
      : { ...giveaway.toObject(), status: 'DRAFT' }
  ))

  const missing = await fetch(`${baseUrl}/api/v1/giveaways/507f1f77bcf86cd799439011/participate`, {
    method: 'POST',
    headers: authHeaders(),
    body: '{}',
  })
  assert.equal(missing.status, 404)
  assert.equal((await missing.json()).error.code, 'GIVEAWAY_NOT_FOUND')

  const draft = await postParticipation(baseUrl, giveaway)
  assert.equal(draft.status, 404)
  assert.equal((await draft.json()).error.code, 'GIVEAWAY_NOT_FOUND')
})

test('active participation fails closed without a wallet before creating records', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const giveaway = activeGiveaway()
  const originalWalletMode = process.env.TEST_WALLET_MODE
  delete process.env.TEST_WALLET_MODE
  t.after(() => {
    if (originalWalletMode === undefined) delete process.env.TEST_WALLET_MODE
    else process.env.TEST_WALLET_MODE = originalWalletMode
  })
  t.mock.method(Giveaway, 'findById', async () => giveaway)
  t.mock.method(GiveawayParticipation, 'findOne', async () => null)

  const response = await postParticipation(baseUrl, giveaway)
  assert.equal(response.status, 503)
  assert.equal((await response.json()).error.code, 'WALLET_UNAVAILABLE')
})

test('malformed participation bodies are rejected before creating records', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const giveaway = activeGiveaway()
  const records = mockParticipationDatabase(t, giveaway)

  const response = await postParticipation(baseUrl, giveaway, { body: { userId: 'forged-user' } })
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, 'INVALID_PARTICIPATION_REQUEST')
  assert.equal(records.transactions.length, 0)
  assert.equal(records.participations.length, 0)

  const invalidPrize = await postParticipation(baseUrl, giveaway, { body: { prizeId: '' } })
  assert.equal(invalidPrize.status, 422)
  assert.equal((await invalidPrize.json()).error.code, 'INVALID_PRIZE')
  assert.equal(records.transactions.length, 0)
})

test('test-only confirmed participation is transactional and repeated idempotency requests replay it', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const giveaway = activeGiveaway()
  const originalWalletMode = process.env.TEST_WALLET_MODE
  process.env.TEST_WALLET_MODE = 'success'
  t.after(() => {
    if (originalWalletMode === undefined) delete process.env.TEST_WALLET_MODE
    else process.env.TEST_WALLET_MODE = originalWalletMode
  })
  const records = mockParticipationDatabase(t, giveaway)

  const first = await postParticipation(baseUrl, giveaway, { key: 'phase-six-request-1' })
  const firstBody = await first.json()
  assert.equal(first.status, 201)
  assert.equal(firstBody.data.status, 'CONFIRMED')
  assert.deepEqual(firstBody.data.entryRequirement, {
    currency: 'VEs',
    amount: 25,
    illustrative: true,
  })
  assert.equal(records.participations.length, 1)
  assert.equal(records.transactions.length, 1)
  assert.equal(records.transactions[0].status, 'SUCCESS')
  assert.ok(records.auditRecords.length >= 2)

  const replay = await postParticipation(baseUrl, giveaway, { key: 'phase-six-request-1' })
  assert.equal(replay.status, 200)
  assert.equal((await replay.json()).data.participationId, firstBody.data.participationId)
  assert.equal(records.participations.length, 1)
  assert.equal(records.transactions.length, 1)
})

test('duplicate participation is rejected', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const giveaway = activeGiveaway()
  const originalWalletMode = process.env.TEST_WALLET_MODE
  process.env.TEST_WALLET_MODE = 'success'
  t.after(() => {
    if (originalWalletMode === undefined) delete process.env.TEST_WALLET_MODE
    else process.env.TEST_WALLET_MODE = originalWalletMode
  })

  const committed = mockParticipationDatabase(t, giveaway)
  const first = await postParticipation(baseUrl, giveaway)
  assert.equal(first.status, 201)
  const duplicate = await postParticipation(baseUrl, giveaway)
  assert.equal(duplicate.status, 409)
  assert.equal((await duplicate.json()).error.code, 'ALREADY_PARTICIPATING')
  assert.equal(committed.participations.length, 1)
})

test('parallel requests cannot create duplicate user/giveaway participation records', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const giveaway = activeGiveaway()
  const originalWalletMode = process.env.TEST_WALLET_MODE
  process.env.TEST_WALLET_MODE = 'success'
  t.after(() => {
    if (originalWalletMode === undefined) delete process.env.TEST_WALLET_MODE
    else process.env.TEST_WALLET_MODE = originalWalletMode
  })
  const records = mockParticipationDatabase(t, giveaway)

  const responses = await Promise.all([
    postParticipation(baseUrl, giveaway, { key: 'parallel-request' }),
    postParticipation(baseUrl, giveaway, { key: 'parallel-request' }),
  ])
  const statuses = responses.map((response) => response.status).sort()
  assert.equal(records.participations.length, 1)
  assert.equal(records.transactions.length, 1)
  assert.equal(statuses.filter((status) => status === 201).length, 1)
  assert.ok(statuses.some((status) => [200, 409, 503].includes(status)))
})

test('failed transaction work rolls back staged participation and entry records', async (t) => {
  useDatabaseState(t)
  const rollbackServer = await startServer(t)
  const rollbackGiveaway = activeGiveaway()
  const originalWalletMode = process.env.TEST_WALLET_MODE
  process.env.TEST_WALLET_MODE = 'success'
  t.after(() => {
    if (originalWalletMode === undefined) delete process.env.TEST_WALLET_MODE
    else process.env.TEST_WALLET_MODE = originalWalletMode
  })
  const rolledBack = mockParticipationDatabase(t, rollbackGiveaway, { failAudit: true })
  const failed = await postParticipation(rollbackServer, rollbackGiveaway)
  assert.equal(failed.status, 500)
  assert.equal((await failed.json()).error.code, 'INTERNAL_SERVER_ERROR')
  assert.equal(rolledBack.transactions.length, 0)
  assert.equal(rolledBack.participations.length, 0)
})

test('participation history uses only the authenticated user and returns safe paginated winner details', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const userId = 'history-owner'
  const giveawayId = new mongoose.Types.ObjectId()
  const prizeId = new mongoose.Types.ObjectId()
  const participation = {
    _id: new mongoose.Types.ObjectId(),
    userId,
    giveawayId: {
      _id: giveawayId,
      title: 'Owned history record',
      slug: 'owned-history',
      status: 'ENDED',
      startAt: new Date(Date.now() - 86_400_000),
      endAt: new Date(Date.now() - 1000),
      winnersPublished: true,
      prizes: [{ _id: prizeId, name: 'Published prize', prizeType: 'DIGITAL' }],
    },
    prizeId,
    entryCurrency: 'SVEs',
    entryAmount: 10,
    status: 'CONFIRMED',
    joinedAt: new Date(),
  }
  const winner = {
    giveawayId,
    prizeId,
    publicDisplayId: 'Winner-17',
    selectedAt: new Date(),
  }

  t.mock.method(GiveawayParticipation, 'find', (filter) => {
    assert.deepEqual(filter, { userId })
    const query = {
      populate: (path) => {
        assert.equal(path, 'giveawayId')
        return query
      },
      sort: (sort) => {
        assert.deepEqual(sort, { joinedAt: -1 })
        return query
      },
      skip: (offset) => {
        assert.equal(offset, 10)
        return query
      },
      limit: (limit) => {
        assert.equal(limit, 10)
        return query
      },
      lean: async () => [participation],
    }
    return query
  })
  t.mock.method(GiveawayParticipation, 'countDocuments', async (filter) => {
    assert.deepEqual(filter, { userId })
    return 11
  })
  t.mock.method(GiveawayWinner, 'find', (filter) => {
    assert.deepEqual(filter, {
      giveawayId: { $in: [giveawayId] },
      userId,
      status: 'PUBLISHED',
    })
    return {
      select: () => ({ lean: async () => [winner] }),
    }
  })

  const response = await fetch(`${baseUrl}/api/v1/giveaways/participations/me?page=2&limit=10&userId=other-user`, {
    headers: authHeaders(userId),
  })
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.deepEqual(body.data.pagination, { page: 2, limit: 10, total: 11, totalPages: 2 })
  assert.equal(body.data.items[0].giveaway.title, 'Owned history record')
  assert.equal(body.data.items[0].prize.name, 'Published prize')
  assert.equal(body.data.items[0].winnerStatus, 'PUBLISHED')
  assert.equal(body.data.items[0].winnerDisplayId, 'Winner-17')
  assert.equal('userId' in body.data.items[0], false)
  assert.equal('transactionId' in body.data.items[0], false)
})

test('invalid participation history pagination returns a structured error', async (t) => {
  useDatabaseState(t)
  const baseUrl = await startServer(t)
  const response = await fetch(`${baseUrl}/api/v1/giveaways/participations/me?page=0`, {
    headers: authHeaders(),
  })
  assert.equal(response.status, 400)
  assert.equal((await response.json()).error.code, 'INVALID_PAGINATION')
})

test('participation model indexes enforce unique ownership and transaction links', () => {
  const participationIndexes = GiveawayParticipation.schema.indexes()
  const userGiveaway = participationIndexes.find(([keys]) => keys.userId === 1 && keys.giveawayId === 1)
  const participationTransaction = participationIndexes.find(([keys]) => keys.transactionId === 1)
  const transactionParticipation = GiveawayEntryTransaction.schema.indexes().find(([keys]) => keys.participationId === 1)
  assert.equal(userGiveaway[1].unique, true)
  assert.equal(participationTransaction[1].unique, true)
  assert.equal(transactionParticipation[1].unique, true)
})

test('participation replay rejects mismatched prize and unavailable wallet outcomes', () => {
  const transaction = {
    giveawayId: 'giveaway-one',
    currency: 'VEs',
    amount: 5,
    status: 'SUCCESS',
  }
  const participation = { prizeId: 'prize-one', status: 'CONFIRMED' }
  assert.throws(
    () => resolveParticipationReplay(transaction, participation, 'prize-two'),
    (error) => error instanceof ApiError && error.code === 'IDEMPOTENCY_KEY_REUSED',
  )
})
