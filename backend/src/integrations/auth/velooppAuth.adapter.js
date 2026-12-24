import { ApiError } from '../../utils/apiError.js'

export async function verifyAuthentication(req) {
  const authorization = req.get('Authorization')

  if (!authorization) {
    throw new ApiError(401, 'LOGIN_REQUIRED', 'Authentication is required.')
  }

  if (process.env.NODE_ENV === 'test' && authorization.startsWith('Bearer ')) {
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
      return { userId, roles, source: 'test-only' }
    }
  }

  if (process.env.NODE_ENV === 'test') {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid test credentials.')
  }

  throw new ApiError(501, 'AUTH_NOT_CONFIGURED', 'VELOOP authentication verification is not configured.')
}
