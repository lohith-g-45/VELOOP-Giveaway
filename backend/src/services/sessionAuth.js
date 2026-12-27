import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { config } from '../config/env.js'
import { Session } from '../models/Session.js'
import { User, safeUserResponse } from '../models/User.js'
import { ApiError } from '../utils/apiError.js'

export const SESSION_COOKIE_NAME = 'app_session'
export const PRE_AUTH_CSRF_COOKIE_NAME = 'app_pre_auth'
export const PRE_AUTH_CSRF_COOKIE_PATH = '/api/v1/auth'
export const PRE_AUTH_CSRF_TTL_MS = 5 * 60 * 1000

export function hashSecret(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters.'
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include uppercase, lowercase and numeric characters.'
  }
  return null
}

export async function hashPassword(password) {
  return bcrypt.hash(password, 12)
}

export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash)
}

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: config.isProduction ? 'strict' : 'lax',
    maxAge: config.sessionMaxAgeMs,
    path: '/',
  })
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: config.isProduction ? 'strict' : 'lax',
    path: '/',
  })
}

export function setPreAuthCsrfCookie(res, state) {
  res.cookie(PRE_AUTH_CSRF_COOKIE_NAME, state, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: config.isProduction ? 'strict' : 'lax',
    maxAge: PRE_AUTH_CSRF_TTL_MS,
    path: PRE_AUTH_CSRF_COOKIE_PATH,
  })
}

export function clearPreAuthCsrfCookie(res) {
  res.clearCookie(PRE_AUTH_CSRF_COOKIE_NAME, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: config.isProduction ? 'strict' : 'lax',
    path: PRE_AUTH_CSRF_COOKIE_PATH,
  })
}

function hashIpAddress(address) {
  if (!address) return undefined
  return createHash('sha256').update(address).digest('hex')
}

export async function createSession(user, req, res) {
  const sessionToken = randomBytes(32).toString('base64url')
  const session = await Session.create({
    userId: user._id,
    tokenHash: hashSecret(sessionToken),
    expiresAt: new Date(Date.now() + config.sessionMaxAgeMs),
    userAgent: req.get('User-Agent')?.slice(0, 500),
    ipHash: hashIpAddress(req.ip),
  })
  setSessionCookie(res, sessionToken)
  return createCsrfToken(session)
}

export async function revokeSession(req) {
  const token = req.cookies?.[SESSION_COOKIE_NAME]
  if (!token) return null
  const session = await Session.findOne({
    tokenHash: hashSecret(token),
    revokedAt: null,
  })
  if (session) {
    session.revokedAt = new Date()
    await session.save()
  }
  return session
}

export async function verifySessionToken(req) {
  const authorization = req.get('Authorization')
  if (authorization?.startsWith('Bearer ') && process.env.NODE_ENV === 'test') {
    const token = authorization.slice(7)
    const configuredToken = process.env.TEST_AUTH_TOKEN
    if (configuredToken && token === configuredToken) {
      const userId = req.get('X-Test-User-Id')
      if (!userId) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Test authentication identity is missing.')
      }
      const roles = (req.get('X-Test-Roles') || '')
        .split(',')
        .map((role) => role.trim())
        .filter(Boolean)
      return {
        userId,
        roles: Array.from(new Set(['USER', ...roles])),
        source: 'test-only',
      }
    }
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid test credentials.')
  }

  if (authorization?.startsWith('Bearer ') && process.env.NODE_ENV === 'production') {
    throw new ApiError(501, 'AUTH_NOT_CONFIGURED', 'VELOOP authentication verification is not configured.')
  }

  const sessionToken = req.cookies?.[SESSION_COOKIE_NAME]
  if (!sessionToken) {
    throw new ApiError(401, 'LOGIN_REQUIRED', 'Authentication is required.')
  }
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
  }

  const session = await Session.findOne({
    tokenHash: hashSecret(sessionToken),
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
  if (!session) {
    throw new ApiError(401, 'SESSION_INVALID', 'Your session is invalid or expired.')
  }

  const user = await User.findById(session.userId).select('+passwordHash')
  if (!user || user.accountStatus !== 'ACTIVE') {
    throw new ApiError(401, 'SESSION_INVALID', 'Your account is unavailable.')
  }

  return {
    userId: user._id.toString(),
    roles: Array.from(new Set(['USER', ...(user.roles || [])])),
    source: 'application-session',
    user,
    session,
  }
}

export function verifyCsrfToken(session, csrfToken) {
  if (!session?._id || typeof session.tokenHash !== 'string'
    || typeof csrfToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(csrfToken)) {
    return false
  }

  const expected = Buffer.from(createCsrfToken(session), 'utf8')
  const supplied = Buffer.from(csrfToken, 'utf8')
  return expected.length === supplied.length && timingSafeEqual(expected, supplied)
}

export function createPreAuthCsrfToken(state) {
  return createHmac('sha256', config.csrfHmacSecret)
    .update('velop-giveaway:preauth-csrf:v1\0')
    .update(state)
    .digest('base64url')
}

export function verifyPreAuthCsrfToken(state, csrfToken) {
  if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state)
    || typeof csrfToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(csrfToken)) {
    return false
  }

  const expected = Buffer.from(createPreAuthCsrfToken(state), 'utf8')
  const supplied = Buffer.from(csrfToken, 'utf8')
  return expected.length === supplied.length && timingSafeEqual(expected, supplied)
}

export function createCsrfToken(session) {
  if (!session?._id || typeof session.tokenHash !== 'string') {
    throw new TypeError('A persisted session is required to derive a CSRF token.')
  }

  return createHmac('sha256', config.csrfHmacSecret)
    .update('velop-giveaway:csrf:v1\0')
    .update(String(session._id))
    .update('\0')
    .update(session.tokenHash)
    .digest('base64url')
}

export function getSafeUserAuth(auth) {
  if (!auth?.user) return null
  return safeUserResponse(auth.user)
}
