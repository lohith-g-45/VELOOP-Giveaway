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
import { hashSecret, hashPassword } from '../src/services/sessionAuth.js'

const originalReadyState = mongoose.connection.readyState
const originals = {
  auditCreate: AuditLog.create,
  preAuthCreate: PreAuthCsrfState.create,
  preAuthDeleteOne: PreAuthCsrfState.deleteOne,
  preAuthFindOne: PreAuthCsrfState.findOne,
  preAuthFindOneAndDelete: PreAuthCsrfState.findOneAndDelete,
  sessionCreate: Session.create,
  sessionFindOne: Session.findOne,
  userCreate: User.create,
  userFindById: User.findById,
  userFindOne: User.findOne,
}
const preAuthStates = new Map()
const sessions = new Map()
let server
let baseUrl
let user

function findActiveSession(query) {
  const session = sessions.get(query.tokenHash)
  if (!session) return null
  if (query.revokedAt === null && session.revokedAt !== null) return null
  if (query.expiresAt?.$gt && session.expiresAt <= query.expiresAt.$gt) return null
  return session
}

async function bootstrap({ preAuthCookie, sessionToken, origin = config.frontendUrl } = {}) {
  const headers = {}
  if (origin) headers.Origin = origin
  const cookies = [
    sessionToken ? `app_session=${sessionToken}` : null,
    preAuthCookie,
  ].filter(Boolean)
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

async function postLogin({
  csrfToken,
  preAuthCookie,
  sessionToken,
  origin = config.frontendUrl,
} = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (origin) headers.Origin = origin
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

async function postRegister({ csrfToken, preAuthCookie, origin = config.frontendUrl } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (origin) headers.Origin = origin
  if (preAuthCookie) headers.Cookie = preAuthCookie
  if (csrfToken !== undefined) headers['X-CSRF-Token'] = csrfToken
  return fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'New Test User',
      email: `new-${randomBytes(6).toString('hex')}@example.test`,
      password: 'TestPass123',
    }),
  })
}

function seedAppSession({ expired = false, revoked = false } = {}) {
  const sessionToken = randomBytes(32).toString('base64url')
  const session = {
    _id: new mongoose.Types.ObjectId(),
    userId: user._id,
    tokenHash: hashSecret(sessionToken),
    expiresAt: new Date(Date.now() + (expired ? -60_000 : 60_000)),
    revokedAt: revoked ? new Date() : null,
    save: async () => undefined,
  }
  sessions.set(session.tokenHash, session)
  return { sessionToken, session }
}

before(async () => {
  mongoose.connection.readyState = 1
  user = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Pre-auth Test User',
    email: 'preauth@example.test',
    roles: ['USER'],
    accountStatus: 'ACTIVE',
    emailVerified: true,
    passwordHash: await hashPassword('TestPass123'),
  }

  PreAuthCsrfState.create = async (fields) => {
    const state = { ...fields }
    preAuthStates.set(fields.stateHash, state)
    return state
  }
  PreAuthCsrfState.findOne = async (query) => {
    const state = preAuthStates.get(query.stateHash)
    return state && state.expiresAt > query.expiresAt.$gt ? state : null
  }
  PreAuthCsrfState.findOneAndDelete = async (query) => {
    const state = preAuthStates.get(query.stateHash)
    if (!state || state.expiresAt <= query.expiresAt.$gt) return null
    preAuthStates.delete(query.stateHash)
    return state
  }
  PreAuthCsrfState.deleteOne = async (query) => {
    preAuthStates.delete(query.stateHash)
  }
  Session.create = async (fields) => {
    const session = {
      ...fields,
      _id: new mongoose.Types.ObjectId(),
      revokedAt: null,
      save: async () => undefined,
    }
    sessions.set(session.tokenHash, session)
    return session
  }
  Session.findOne = async (query) => findActiveSession(query)
  User.findOne = (query) => {
    const result = query.email === user.email ? user : null
    return {
      select: async () => result,
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    }
  }
  User.findById = () => ({ select: async () => user })
  User.create = async (fields) => ({ ...fields, _id: new mongoose.Types.ObjectId() })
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
  AuditLog.create = originals.auditCreate
  PreAuthCsrfState.create = originals.preAuthCreate
  PreAuthCsrfState.deleteOne = originals.preAuthDeleteOne
  PreAuthCsrfState.findOne = originals.preAuthFindOne
  PreAuthCsrfState.findOneAndDelete = originals.preAuthFindOneAndDelete
  Session.create = originals.sessionCreate
  Session.findOne = originals.sessionFindOne
  User.create = originals.userCreate
  User.findById = originals.userFindById
  User.findOne = originals.userFindOne
  mongoose.connection.readyState = originalReadyState
})

test('pre-auth persistence stores only a state hash with a TTL expiry index', () => {
  const state = new PreAuthCsrfState({
    stateHash: 'a'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
  })
  assert.equal(state.stateHash, 'a'.repeat(64))
  assert.equal(PreAuthCsrfState.schema.path('state'), undefined)
  assert.equal(PreAuthCsrfState.schema.path('csrfToken'), undefined)
  assert.equal(PreAuthCsrfState.schema.path('expiresAt').options.index.expireAfterSeconds, 0)
})

test('bootstrap requires the configured Origin', async () => {
  const missing = await bootstrap({ origin: null })
  assert.equal(missing.response.status, 403)
  const incorrect = await bootstrap({ origin: 'https://untrusted.example' })
  assert.equal(incorrect.response.status, 403)
})

test('POST bootstrap accepts the configured Origin without requiring an existing CSRF token', async () => {
  const stateCount = preAuthStates.size
  const csrf = await bootstrap()

  assert.equal(csrf.response.status, 200)
  assert.match(csrf.body.data.csrfToken, /^[A-Za-z0-9_-]{43}$/)
  assert.ok(csrf.preAuthCookie)
  assert.equal(preAuthStates.size, stateCount + 1)
})

test('login succeeds despite valid, expired, revoked, and malformed app_session cookies', async () => {
  const cases = [
    { name: 'valid existing session', ...seedAppSession() },
    { name: 'expired session', ...seedAppSession({ expired: true }) },
    { name: 'revoked session', ...seedAppSession({ revoked: true }) },
    { name: 'malformed session', sessionToken: 'not-a-valid-session-token', session: null },
  ]

  for (const { name, sessionToken, session } of cases) {
    const csrf = await bootstrap({ sessionToken })
    assert.equal(csrf.response.status, 200, name)
    const login = await postLogin({
      csrfToken: csrf.body.data.csrfToken,
      preAuthCookie: csrf.preAuthCookie,
      sessionToken,
    })
    assert.equal(login.status, 200, name)
    assert.match(login.headers.get('set-cookie') || '', /app_session=/, name)
    if (name === 'valid existing session') assert.ok(session.revokedAt instanceof Date)
  }
})

test('login rejects missing or invalid pre-authentication CSRF tokens', async () => {
  const csrf = await bootstrap()
  const missing = await postLogin({ preAuthCookie: csrf.preAuthCookie })
  assert.equal(missing.status, 403)
  assert.equal((await missing.json()).error.code, 'CSRF_INVALID')

  const invalid = await postLogin({
    csrfToken: 'invalid-token',
    preAuthCookie: csrf.preAuthCookie,
  })
  assert.equal(invalid.status, 403)
  assert.equal((await invalid.json()).error.code, 'CSRF_INVALID')
})

test('registration succeeds with valid pre-auth state and issues authenticated session state', async () => {
  const csrf = await bootstrap()
  const registration = await postRegister({
    csrfToken: csrf.body.data.csrfToken,
    preAuthCookie: csrf.preAuthCookie,
  })
  assert.equal(registration.status, 201)
  assert.match(registration.headers.get('set-cookie') || '', /app_session=/)
  const body = await registration.json()
  assert.equal(body.data.csrfToken.length, 43)
})

test('registration rejects missing or invalid pre-authentication CSRF tokens', async () => {
  const csrf = await bootstrap()
  const missing = await postRegister({ preAuthCookie: csrf.preAuthCookie })
  assert.equal(missing.status, 403)

  const invalid = await postRegister({
    csrfToken: 'invalid-token',
    preAuthCookie: csrf.preAuthCookie,
  })
  assert.equal(invalid.status, 403)
})

test('login rejects a mismatched Origin even with valid pre-auth state', async () => {
  const csrf = await bootstrap()
  const login = await postLogin({
    csrfToken: csrf.body.data.csrfToken,
    preAuthCookie: csrf.preAuthCookie,
    origin: 'https://untrusted.example',
  })
  assert.equal(login.status, 403)
  assert.equal((await login.json()).error.code, 'CSRF_INVALID')
})
