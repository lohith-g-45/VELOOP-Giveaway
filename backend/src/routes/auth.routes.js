import { Router } from 'express'
import mongoose from 'mongoose'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { User, safeUserResponse } from '../models/User.js'
import { AuditLog } from '../models/AuditLog.js'
import { PreAuthCsrfState } from '../models/PreAuthCsrfState.js'
import { authenticate } from '../middleware/authenticate.js'
import { csrfProtection, hasAllowedOrigin, preAuthCsrfProtection } from '../middleware/csrfProtection.js'
import {
  clearSessionCookie,
  createSession,
  createPreAuthCsrfToken,
  hashSecret,
  normalizeEmail,
  PRE_AUTH_CSRF_COOKIE_NAME,
  PRE_AUTH_CSRF_TTL_MS,
  revokeSession,
  setPreAuthCsrfCookie,
  validatePassword,
  hashPassword,
  verifyPassword,
  createCsrfToken,
} from '../services/sessionAuth.js'
import { ApiError } from '../utils/apiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

const router = Router()

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => (req.method === 'POST' && req.path === '/csrf')
    || (req.method === 'GET' && req.path === '/me'),
  handler: (req, res) => res.status(429).json({
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please try again later.',
    },
    meta: { requestId: res.locals.requestId },
  }),
})

const csrfBootstrapRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many secure authentication requests. Please try again later.',
    },
    meta: { requestId: res.locals.requestId },
  }),
})

router.use(authRateLimit)

function requireDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
  }
}

function validateName(name) {
  return typeof name === 'string'
    && name.trim().length >= 2
    && name.trim().length <= 100
}

function validateEmail(email) {
  return typeof email === 'string'
    && email.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function buildPublicRegistrationUser({ name, email, passwordHash }) {
  return {
    name,
    email,
    passwordHash,
    roles: ['USER'],
    accountStatus: 'ACTIVE',
    emailVerified: false,
  }
}

router.post('/csrf', csrfBootstrapRateLimit, asyncHandler(async (req, res) => {
  if (!hasAllowedOrigin(req)) {
    throw new ApiError(403, 'CSRF_INVALID', 'The request origin is not allowed.')
  }
  requireDatabase()
  res.set('Cache-Control', 'no-store')

  const existingState = req.cookies?.[PRE_AUTH_CSRF_COOKIE_NAME]
  const validState = typeof existingState === 'string'
    && /^[A-Za-z0-9_-]{43}$/.test(existingState)
    ? await PreAuthCsrfState.findOne({
      stateHash: hashSecret(existingState),
      expiresAt: { $gt: new Date() },
    })
    : null

  if (validState) {
    return sendSuccess(res, { csrfToken: createPreAuthCsrfToken(existingState) })
  }

  if (typeof existingState === 'string' && /^[A-Za-z0-9_-]{43}$/.test(existingState)) {
    await PreAuthCsrfState.deleteOne({ stateHash: hashSecret(existingState) })
  }

  const state = randomBytes(32).toString('base64url')
  await PreAuthCsrfState.create({
    stateHash: hashSecret(state),
    expiresAt: new Date(Date.now() + PRE_AUTH_CSRF_TTL_MS),
  })
  setPreAuthCsrfCookie(res, state)
  return sendSuccess(res, { csrfToken: createPreAuthCsrfToken(state) })
}))

router.post('/register', preAuthCsrfProtection, asyncHandler(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  const email = normalizeEmail(req.body?.email)
  const password = req.body?.password

  if (!validateName(name)) {
    throw new ApiError(422, 'INVALID_NAME', 'A valid full name is required.')
  }
  if (!validateEmail(email)) {
    throw new ApiError(422, 'INVALID_EMAIL', 'A valid email address is required.')
  }
  const passwordError = validatePassword(password)
  if (passwordError) {
    throw new ApiError(422, 'INVALID_PASSWORD', passwordError)
  }
  requireDatabase()

  const existing = await User.findOne({ email })
  if (existing) {
    throw new ApiError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.')
  }

  const passwordHash = await hashPassword(password)
  let user
  try {
    user = await User.create(buildPublicRegistrationUser({
      name,
      email,
      passwordHash,
    }))
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.')
    }
    throw error
  }

  await revokeSession(req)
  const csrfToken = await createSession(user, req, res)
  await AuditLog.create({
    actorType: 'USER',
    actorId: user._id.toString(),
    action: 'APPLICATION_ACCOUNT_REGISTERED',
    targetType: 'USER',
    targetId: user._id.toString(),
    result: 'SUCCESS',
    requestId: res.locals.requestId,
    details: { emailVerified: false },
  })

  return sendSuccess(res, {
    user: safeUserResponse(user),
    csrfToken,
  }, 201)
}))

router.post('/login', preAuthCsrfProtection, asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const password = req.body?.password
  if (!validateEmail(email) || typeof password !== 'string') {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'The email or password is invalid.')
  }
  requireDatabase()

  const user = await User.findOne({ email }).select('+passwordHash')
  const passwordMatches = user
    ? await verifyPassword(password, user.passwordHash)
    : await bcryptDummyCompare(password)

  if (!user || !passwordMatches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'The email or password is invalid.')
  }
  if (user.accountStatus !== 'ACTIVE') {
    throw new ApiError(403, 'ACCOUNT_UNAVAILABLE', 'This account is unavailable.')
  }

  await revokeSession(req)
  const csrfToken = await createSession(user, req, res)
  await AuditLog.create({
    actorType: 'USER',
    actorId: user._id.toString(),
    action: 'APPLICATION_LOGIN',
    targetType: 'USER',
    targetId: user._id.toString(),
    result: 'SUCCESS',
    requestId: res.locals.requestId,
  })

  return sendSuccess(res, {
    user: safeUserResponse(user),
    csrfToken,
  })
}))

async function bcryptDummyCompare(password) {
  const dummyHash = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.c9TjH9DgVxj9pVd7t1e2Qj2qQvYlPzu'
  await bcrypt.compare(password, dummyHash)
  return false
}

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  if (!req.auth?.user) {
    throw new ApiError(401, 'LOGIN_REQUIRED', 'Authentication is required.')
  }
  return sendSuccess(res, {
    user: safeUserResponse(req.auth.user),
    csrfToken: createCsrfToken(req.auth.session),
  })
}))

router.post('/logout', authenticate, csrfProtection, asyncHandler(async (req, res) => {
  await revokeSession(req)
  clearSessionCookie(res)
  if (req.auth?.user) {
    await AuditLog.create({
      actorType: 'USER',
      actorId: req.auth.user._id.toString(),
      action: 'APPLICATION_LOGOUT',
      targetType: 'USER',
      targetId: req.auth.user._id.toString(),
      result: 'SUCCESS',
      requestId: res.locals.requestId,
    })
  }
  return sendSuccess(res, { loggedOut: true })
}))

router.post('/forgot-password', preAuthCsrfProtection, asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  if (email && !validateEmail(email)) {
    throw new ApiError(422, 'INVALID_EMAIL', 'A valid email address is required.')
  }
  return sendSuccess(res, {
    status: 'EMAIL_DELIVERY_PENDING',
    message: 'Password reset email delivery is not configured. No reset email was sent.',
  }, 202)
}))

export default router
