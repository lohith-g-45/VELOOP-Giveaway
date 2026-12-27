import { config } from '../config/env.js'
import { ApiError } from '../utils/apiError.js'
import { PreAuthCsrfState } from '../models/PreAuthCsrfState.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import {
  clearPreAuthCsrfCookie,
  hashSecret,
  PRE_AUTH_CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifyCsrfToken,
  verifyPreAuthCsrfToken,
} from '../services/sessionAuth.js'

export function hasAllowedOrigin(req) {
  return req.get('Origin') === config.frontendUrl
}

export function csrfProtection(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next()
    return
  }

  const origin = req.get('Origin')
  const hasSessionCookie = Boolean(req.cookies?.[SESSION_COOKIE_NAME])
  if (hasSessionCookie && (!origin || origin !== config.frontendUrl)) {
    next(new ApiError(403, 'CSRF_INVALID', 'The request origin is not allowed.'))
    return
  }

  if (!hasSessionCookie) {
    next()
    return
  }

  if (!req.auth?.session) {
    next(new ApiError(403, 'CSRF_INVALID', 'A valid session and CSRF token are required.'))
    return
  }

  const csrfToken = req.get('X-CSRF-Token')
  if (!verifyCsrfToken(req.auth.session, csrfToken)) {
    next(new ApiError(403, 'CSRF_INVALID', 'The CSRF token is invalid or missing.'))
  } else {
    next()
  }
}

export const preAuthCsrfProtection = asyncHandler(async (req, res, next) => {
  if (!hasAllowedOrigin(req)) {
    throw new ApiError(403, 'CSRF_INVALID', 'The request origin is not allowed.')
  }

  const state = req.cookies?.[PRE_AUTH_CSRF_COOKIE_NAME]
  const csrfToken = req.get('X-CSRF-Token')
  if (!verifyPreAuthCsrfToken(state, csrfToken)) {
    throw new ApiError(403, 'CSRF_INVALID', 'A valid pre-authentication CSRF token is required.')
  }

  const consumedState = await PreAuthCsrfState.findOneAndDelete({
    stateHash: hashSecret(state),
    expiresAt: { $gt: new Date() },
  })
  if (!consumedState) {
    throw new ApiError(403, 'CSRF_INVALID', 'The pre-authentication CSRF token has expired or was already used.')
  }

  clearPreAuthCsrfCookie(res)
  next()
})
