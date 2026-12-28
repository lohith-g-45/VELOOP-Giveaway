import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import { createApp } from '../src/app.js'
import { PreAuthCsrfState } from '../src/models/PreAuthCsrfState.js'
import { User } from '../src/models/User.js'
import { Session } from '../src/models/Session.js'
import {
  hashPassword,
  normalizeEmail,
  validatePassword,
  verifyPassword,
  hashSecret,
  verifyCsrfToken,
  createCsrfToken,
} from '../src/services/sessionAuth.js'

let server
let baseUrl
const originalReadyState = mongoose.connection.readyState
const originalPreAuthMethods = {
  create: PreAuthCsrfState.create,
  deleteOne: PreAuthCsrfState.deleteOne,
  findOne: PreAuthCsrfState.findOne,
  findOneAndDelete: PreAuthCsrfState.findOneAndDelete,
}
const preAuthStates = new Map()

async function getPreAuthState() {
  const readyState = mongoose.connection.readyState
  mongoose.connection.readyState = 1
  try {
    const response = await fetch(`${baseUrl}/api/v1/auth/csrf`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173' },
    })
    const body = await response.json()
    return {
      csrfToken: body.data.csrfToken,
      cookie: response.headers.get('set-cookie')?.split(';', 1)[0],
    }
  } finally {
    mongoose.connection.readyState = readyState
  }
}

before(async () => {
  process.env.NODE_ENV = 'test'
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
  PreAuthCsrfState.create = originalPreAuthMethods.create
  PreAuthCsrfState.deleteOne = originalPreAuthMethods.deleteOne
  PreAuthCsrfState.findOne = originalPreAuthMethods.findOne
  PreAuthCsrfState.findOneAndDelete = originalPreAuthMethods.findOneAndDelete
  mongoose.connection.readyState = originalReadyState
})

test('independent user model normalizes email and forces safe defaults', () => {
  const user = new User({
    name: 'Independent User',
    email: '  User@Example.COM ',
    passwordHash: '$2b$12$test-only-not-a-real-hash',
  })
  assert.equal(user.email, 'user@example.com')
  assert.deepEqual(user.roles, ['USER'])
  assert.equal(user.accountStatus, 'ACTIVE')
  assert.equal(user.emailVerified, false)
  assert.equal(User.schema.path('passwordHash').options.select, false)
})

test('password validation and bcrypt hashing reject weak passwords', async () => {
  assert.ok(validatePassword('short'))
  assert.ok(validatePassword('lowercase123'))
  assert.equal(validatePassword('StrongPass123'), null)
  const hash = await hashPassword('StrongPass123')
  assert.notEqual(hash, 'StrongPass123')
  assert.equal(await verifyPassword('StrongPass123', hash), true)
  assert.equal(await verifyPassword('WrongPass123', hash), false)
})

test('email normalization and session-bound CSRF tokens are deterministic', () => {
  assert.equal(normalizeEmail('  User@Example.COM '), 'user@example.com')
  const session = {
    _id: new mongoose.Types.ObjectId(),
    tokenHash: hashSecret(randomBytes(32).toString('base64url')),
  }
  const csrfToken = createCsrfToken(session)
  assert.equal(createCsrfToken(session), csrfToken)
  assert.equal(verifyCsrfToken(session, csrfToken), true)
  assert.equal(verifyCsrfToken(session, undefined), false)
  assert.equal(verifyCsrfToken(session, 'wrong-token'), false)
  assert.equal(verifyCsrfToken({
    _id: new mongoose.Types.ObjectId(),
    tokenHash: session.tokenHash,
  }, csrfToken), false)
})

test('session model stores hashed material and TTL expiry', () => {
  const expiresAt = new Date(Date.now() + 3600000)
  const session = new Session({
    userId: new mongoose.Types.ObjectId(),
    tokenHash: 'a'.repeat(64),
    expiresAt,
  })
  assert.equal(session.tokenHash, 'a'.repeat(64))
  assert.equal(Session.schema.path('csrfTokenHash'), undefined)
  assert.equal(session.revokedAt, null)
  assert.equal(Session.schema.path('expiresAt').options.index.expireAfterSeconds, 0)
})

test('GET is no longer accepted for pre-authentication CSRF bootstrap', async () => {
  const stateCount = preAuthStates.size
  const response = await fetch(`${baseUrl}/api/v1/auth/csrf`, {
    method: 'GET',
    headers: { Origin: 'http://localhost:5173' },
  })

  assert.equal(response.status, 404)
  assert.equal(preAuthStates.size, stateCount)
})

test('registration and login fail safely without MongoDB', async () => {
  const registerCsrf = await getPreAuthState()
  const register = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:5173',
      Cookie: registerCsrf.cookie,
      'X-CSRF-Token': registerCsrf.csrfToken,
    },
    body: JSON.stringify({
      name: 'Independent User',
      email: 'independent@example.test',
      password: 'StrongPass123',
    }),
  })
  assert.equal(register.status, 503)
  assert.equal((await register.json()).error.code, 'DATABASE_UNAVAILABLE')

  const loginCsrf = await getPreAuthState()
  const login = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:5173',
      Cookie: loginCsrf.cookie,
      'X-CSRF-Token': loginCsrf.csrfToken,
    },
    body: JSON.stringify({ email: 'independent@example.test', password: 'StrongPass123' }),
  })
  assert.equal(login.status, 503)
  assert.equal((await login.json()).error.code, 'DATABASE_UNAVAILABLE')
})

test('authentication me, logout and claim protected routes require sessions', async () => {
  const me = await fetch(`${baseUrl}/api/v1/auth/me`)
  assert.equal(me.status, 401)
  assert.equal((await me.json()).error.code, 'LOGIN_REQUIRED')

  const logout = await fetch(`${baseUrl}/api/v1/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
  })
  assert.equal(logout.status, 401)

  const protectedRoute = await fetch(`${baseUrl}/api/v1/giveaways/507f1f77bcf879439011/my-status`)
  assert.equal(protectedRoute.status, 401)
})

test('password reset endpoint never claims email delivery', async () => {
  const preAuth = await getPreAuthState()
  const response = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:5173',
      Cookie: preAuth.cookie,
      'X-CSRF-Token': preAuth.csrfToken,
    },
    body: JSON.stringify({ email: 'independent@example.test' }),
  })
  assert.equal(response.status, 202)
  const body = await response.json()
  assert.equal(body.data.status, 'EMAIL_DELIVERY_PENDING')
  assert.equal(body.data.message.includes('No reset email was sent'), true)
})

test('invalid registration inputs are rejected before database work', async () => {
  const weakCsrf = await getPreAuthState()
  const weakPassword = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:5173',
      Cookie: weakCsrf.cookie,
      'X-CSRF-Token': weakCsrf.csrfToken,
    },
    body: JSON.stringify({
      name: 'Independent User',
      email: 'independent@example.test',
      password: 'weak',
    }),
  })
  assert.equal(weakPassword.status, 422)
  assert.equal((await weakPassword.json()).error.code, 'INVALID_PASSWORD')

  const roleCsrf = await getPreAuthState()
  const clientAdminRole = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:5173',
      Cookie: roleCsrf.cookie,
      'X-CSRF-Token': roleCsrf.csrfToken,
    },
    body: JSON.stringify({
      name: 'Independent User',
      email: 'independent@example.test',
      password: 'StrongPass123',
      roles: ['ADMIN'],
    }),
  })
  assert.equal(clientAdminRole.status, 503)
  assert.equal((await clientAdminRole.json()).error.code, 'DATABASE_UNAVAILABLE')
})
