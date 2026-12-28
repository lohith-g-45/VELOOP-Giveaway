import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, before, test } from 'node:test'
import mongoose from 'mongoose'
import { config } from '../src/config/env.js'
import { createApp } from '../src/app.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { PreAuthCsrfState } from '../src/models/PreAuthCsrfState.js'
import { Session } from '../src/models/Session.js'
import { User } from '../src/models/User.js'
import { createCsrfToken, hashPassword, hashSecret, verifyCsrfToken } from '../src/services/sessionAuth.js'
import { ApiError } from '../src/utils/apiError.js'

const originalSessionCreate = Session.create
const originalSessionFindOne = Session.findOne
const originalPreAuthCreate = PreAuthCsrfState.create
const originalPreAuthFindOne = PreAuthCsrfState.findOne
const originalPreAuthFindOneAndDelete = PreAuthCsrfState.findOneAndDelete
const originalPreAuthDeleteOne = PreAuthCsrfState.deleteOne
const originalUserFindOne = User.findOne
const originalUserCreate = User.create
const originalUserFindById = User.findById
const originalAuditCreate = AuditLog.create
const originalStartSession = mongoose.startSession
const originalReadyState = mongoose.connection.readyState
const sessionsByHash = new Map()
const preAuthStatesByHash = new Map()
let server
let baseUrl
let sessionWrites = 0
let startSessionCalls = 0
let user

function findActiveSession(query) {
  const session = sessionsByHash.get(query.tokenHash)
  if (!session) return null
  if (query.revokedAt === null && session.revokedAt !== null) return null
  if (query.expiresAt?.$gt && session.expiresAt <= query.expiresAt.$gt) return null
  return session
}

async function requestMe(cookie) {
  return fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { Cookie: cookie },
  })
}

async function requestPreAuthBootstrap({
  preAuthCookie,
  sessionToken,
  origin = config.frontendUrl,
} = {}) {
  const cookies = [
    sessionToken ? `app_session=${sessionToken}` : null,
    preAuthCookie,
  ].filter(Boolean)
  const headers = {}
  if (origin) headers.Origin = origin
  if (cookies.length) headers.Cookie = cookies.join('; ')

  const response = await fetch(`${baseUrl}/api/v1/auth/csrf`, {
    method: 'POST',
    headers,
  })
  const body = await response.json()
  const setCookie = response.headers.get('set-cookie')
  return {
    response,
    body,
    preAuthCookie: setCookie?.split(';', 1)[0] || preAuthCookie,
  }
}

async function requestLogin({
  csrfToken,
  preAuthCookie,
  sessionToken,
  origin = config.frontendUrl,
} = {}) {
  const headers = {
    'Content-Type': 'application/json',
    Origin: origin,
  }
  const cookies = [
    sessionToken ? `app_session=${sessionToken}` : null,
    preAuthCookie,
  ].filter(Boolean)
  if (cookies.length) headers.Cookie = cookies.join('; ')
  if (csrfToken !== undefined) headers['X-CSRF-Token'] = csrfToken

  return fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: user.email, password: 'TestPass123' }),
  })
}

function responseCookie(response, name) {
  const header = response.headers.get('set-cookie') || ''
  const match = header.match(new RegExp(`(?:^|,\\s*)${name}=([^;,]*)`))
  return match ? `${name}=${match[1]}` : null
}

function validGiveawayPayload() {
  return {
    title: 'CSRF test giveaway',
    slug: 'csrf-test-giveaway',
    description: 'Isolated request-boundary test.',
    startAt: '2035-01-01T10:00:00.000Z',
    endAt: '2035-01-02T10:00:00.000Z',
    prizes: [{
      name: 'Test prize',
      prizeType: 'DIGITAL',
      entryCurrency: 'VEs',
      entryAmount: 0,
      winnerCount: 1,
    }],
  }
}

before(async () => {
  mongoose.connection.readyState = 1
  user = {
    _id: new mongoose.Types.ObjectId(),
    name: 'CSRF Test Admin',
    email: 'csrf-test-admin@example.test',
    roles: ['USER', 'ADMIN'],
    accountStatus: 'ACTIVE',
    emailVerified: true,
    passwordHash: await hashPassword('TestPass123'),
  }

  Session.create = async (fields) => {
    const session = {
      ...fields,
      _id: new mongoose.Types.ObjectId(),
      revokedAt: null,
      save: async () => { sessionWrites += 1 },
    }
    sessionsByHash.set(session.tokenHash, session)
    return session
  }
  Session.findOne = async (query) => findActiveSession(query)
  PreAuthCsrfState.create = async (fields) => {
    const state = { ...fields }
    preAuthStatesByHash.set(fields.stateHash, state)
    return state
  }
  PreAuthCsrfState.findOne = async (query) => {
    const state = preAuthStatesByHash.get(query.stateHash)
    return state && state.expiresAt > query.expiresAt.$gt ? state : null
  }
  PreAuthCsrfState.findOneAndDelete = async (query) => {
    const state = preAuthStatesByHash.get(query.stateHash)
    if (!state || state.expiresAt <= query.expiresAt.$gt) return null
    preAuthStatesByHash.delete(query.stateHash)
    return state
  }
  PreAuthCsrfState.deleteOne = async (query) => {
    preAuthStatesByHash.delete(query.stateHash)
  }
  User.findOne = (query) => ({
    select: async () => query.email === user.email ? user : null,
  })
  User.create = async (fields) => ({
    ...fields,
    _id: new mongoose.Types.ObjectId(),
  })
  User.findById = () => ({ select: async () => user })
  AuditLog.create = async () => undefined

  server = createApp().listen(0, '127.0.0.1')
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
  Session.create = originalSessionCreate
  Session.findOne = originalSessionFindOne
  PreAuthCsrfState.create = originalPreAuthCreate
  PreAuthCsrfState.findOne = originalPreAuthFindOne
  PreAuthCsrfState.findOneAndDelete = originalPreAuthFindOneAndDelete
  PreAuthCsrfState.deleteOne = originalPreAuthDeleteOne
  User.findOne = originalUserFindOne
  User.create = originalUserCreate
  User.findById = originalUserFindById
  AuditLog.create = originalAuditCreate
  mongoose.startSession = originalStartSession
  mongoose.connection.readyState = originalReadyState
})

test('fresh browser login consumes pre-auth state and shares a stable authenticated token', async () => {
  const bootstrap = await requestPreAuthBootstrap()
  assert.equal(bootstrap.response.status, 200)
  const login = await requestLogin({
    csrfToken: bootstrap.body.data.csrfToken,
    preAuthCookie: bootstrap.preAuthCookie,
  })
  assert.equal(login.status, 200)
  const loginBody = await login.json()
  const sessionCookie = responseCookie(login, 'app_session')
  assert.equal(typeof sessionCookie, 'string')
  assert.equal(/;\s*HttpOnly/i.test(login.headers.get('set-cookie') || ''), true)
  assert.equal(/app_pre_auth=;.*Expires=/i.test(login.headers.get('set-cookie') || ''), true)
  assert.equal(preAuthStatesByHash.size, 0)

  const [first, second] = await Promise.all([
    requestMe(sessionCookie),
    requestMe(sessionCookie),
  ])
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  const [firstBody, secondBody] = await Promise.all([first.json(), second.json()])
  const returnedTokens = [loginBody.data.csrfToken, firstBody.data.csrfToken, secondBody.data.csrfToken]
  assert.equal(returnedTokens.every((token) => token === returnedTokens[0]), true)
  assert.equal(sessionWrites, 0)

  const third = await requestMe(sessionCookie)
  assert.equal(third.status, 200)
  const thirdBody = await third.json()
  assert.equal(thirdBody.data.csrfToken === returnedTokens[0], true)

  const logout = await fetch(`${baseUrl}/api/v1/auth/logout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
      Origin: config.frontendUrl,
      'X-CSRF-Token': loginBody.data.csrfToken,
    },
    body: '{}',
  })
  assert.equal(logout.status, 200)
  assert.equal((await requestMe(sessionCookie)).status, 401)
})

test('bootstrap cookie is HttpOnly, short-lived, and parallel bootstrap calls are idempotent', async () => {
  const initial = await requestPreAuthBootstrap()
  assert.equal(initial.response.status, 200)
  assert.match(initial.body.data.csrfToken, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(initial.body.data.csrfToken === initial.preAuthCookie.split('=', 2)[1], false)
  const cookieHeader = initial.response.headers.get('set-cookie') || ''
  assert.match(cookieHeader, /;\s*HttpOnly/i)
  assert.match(cookieHeader, /;\s*SameSite=Lax/i)
  assert.match(cookieHeader, /;\s*Path=\/api\/v1\/auth/i)
  assert.match(cookieHeader, /;\s*Max-Age=300/i)

  const [first, second] = await Promise.all([
    requestPreAuthBootstrap({ preAuthCookie: initial.preAuthCookie }),
    requestPreAuthBootstrap({ preAuthCookie: initial.preAuthCookie }),
  ])
  assert.equal(first.response.status, 200)
  assert.equal(second.response.status, 200)
  assert.equal(first.body.data.csrfToken, initial.body.data.csrfToken)
  assert.equal(second.body.data.csrfToken, initial.body.data.csrfToken)
  assert.equal(preAuthStatesByHash.size, 1)
})

test('parallel login submissions consume a pre-authentication token only once', async () => {
  const bootstrap = await requestPreAuthBootstrap()
  const requests = [
    requestLogin({
      csrfToken: bootstrap.body.data.csrfToken,
      preAuthCookie: bootstrap.preAuthCookie,
    }),
    requestLogin({
      csrfToken: bootstrap.body.data.csrfToken,
      preAuthCookie: bootstrap.preAuthCookie,
    }),
  ]
  const responses = await Promise.all(requests)
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 403])
})

test('expired pre-authentication state is replaced and the old token cannot be replayed', async () => {
  const initial = await requestPreAuthBootstrap()
  const stateCookie = initial.preAuthCookie.split('=', 2)[1]
  preAuthStatesByHash.get(hashSecret(stateCookie)).expiresAt = new Date(Date.now() - 1)

  const refreshed = await requestPreAuthBootstrap({ preAuthCookie: initial.preAuthCookie })
  assert.equal(refreshed.response.status, 200)
  assert.notEqual(refreshed.preAuthCookie, initial.preAuthCookie)
  const replay = await requestLogin({
    csrfToken: initial.body.data.csrfToken,
    preAuthCookie: initial.preAuthCookie,
  })
  assert.equal(replay.status, 403)
})

test('revoked and expired sessions cannot authenticate /me with the derived token', async () => {
  const sessionToken = randomBytes(32).toString('base64url')
  const sessionHash = hashSecret(sessionToken)
  const session = {
    _id: new mongoose.Types.ObjectId(),
    userId: user._id,
    tokenHash: sessionHash,
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
  }
  sessionsByHash.set(sessionHash, session)
  const cookie = `app_session=${sessionToken}`

  session.expiresAt = new Date(Date.now() - 1)
  const expiredResponse = await requestMe(cookie)
  assert.equal(expiredResponse.status, 401)
  assert.equal((await expiredResponse.json()).error.code, 'SESSION_INVALID')

  session.expiresAt = new Date(Date.now() + 60_000)
  session.revokedAt = new Date()
  const revokedResponse = await requestMe(cookie)
  assert.equal(revokedResponse.status, 401)
  assert.equal((await revokedResponse.json()).error.code, 'SESSION_INVALID')
})

test('admin POST and PATCH require valid session-bound CSRF and matching Origin', async () => {
  const bootstrap = await requestPreAuthBootstrap()
  const login = await requestLogin({
    csrfToken: bootstrap.body.data.csrfToken,
    preAuthCookie: bootstrap.preAuthCookie,
  })
  assert.equal(login.status, 200)
  const loginBody = await login.json()
  const cookie = responseCookie(login, 'app_session')
  const csrfToken = loginBody.data.csrfToken
  const originalStart = mongoose.startSession
  mongoose.startSession = async () => {
    startSessionCalls += 1
    throw new ApiError(503, 'TEST_BOUNDARY', 'Isolated test boundary reached before database work.')
  }

  try {
    const rejectedRequests = [
      fetch(`${baseUrl}/api/v1/admin/giveaways`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: config.frontendUrl,
        },
        body: JSON.stringify(validGiveawayPayload()),
      }),
      fetch(`${baseUrl}/api/v1/admin/giveaways`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: config.frontendUrl,
          'X-CSRF-Token': 'invalid-token',
        },
        body: JSON.stringify(validGiveawayPayload()),
      }),
      fetch(`${baseUrl}/api/v1/admin/giveaways/507f1f77bcf86cd799439011`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: config.frontendUrl,
        },
        body: JSON.stringify({ title: 'Updated title' }),
      }),
      fetch(`${baseUrl}/api/v1/admin/giveaways/507f1f77bcf86cd799439011`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: 'https://untrusted.example',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ title: 'Updated title' }),
      }),
    ]
    const rejectedResponses = await Promise.all(rejectedRequests)
    assert.equal(rejectedResponses.every((response) => response.status === 403), true)
    assert.equal(startSessionCalls, 0)

    for (const [path, method, body] of [
      ['/api/v1/admin/giveaways', 'POST', validGiveawayPayload()],
      ['/api/v1/admin/giveaways/507f1f77bcf86cd799439011', 'PATCH', { title: 'Updated title' }],
    ]) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          Origin: config.frontendUrl,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(body),
      })
      assert.equal(response.status, 503)
      assert.equal((await response.json()).error.code, 'TEST_BOUNDARY')
    }
    assert.equal(startSessionCalls, 2)
  } finally {
    mongoose.startSession = originalStart
  }
})

test('a CSRF token from another session is rejected', async () => {
  const firstSession = {
    _id: new mongoose.Types.ObjectId(),
    tokenHash: randomBytes(32).toString('hex'),
  }
  const secondSession = {
    _id: new mongoose.Types.ObjectId(),
    tokenHash: randomBytes(32).toString('hex'),
  }
  const firstToken = createCsrfToken(firstSession)
  assert.equal(verifyCsrfToken(secondSession, firstToken), false)
})
