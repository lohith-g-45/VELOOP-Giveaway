import 'dotenv/config'

const allowedEnvironments = new Set(['development', 'test', 'production'])

function parsePort(value) {
  const port = Number(value ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.')
  }
  return port
}

function parseFrontendUrl(value, nodeEnv) {
  const configuredUrl = value?.trim()
  const urlValue = configuredUrl || (nodeEnv === 'production' ? '' : 'http://localhost:5173')

  if (!urlValue) {
    throw new Error('FRONTEND_URL must be set in production.')
  }

  let url
  try {
    url = new URL(urlValue)
  } catch {
    throw new Error('FRONTEND_URL must be a valid HTTP or HTTPS origin.')
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('FRONTEND_URL must be a valid HTTP or HTTPS origin without a path.')
  }

  if (nodeEnv === 'production') {
    if (url.protocol !== 'https:') {
      throw new Error('FRONTEND_URL must use HTTPS in production.')
    }
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
      throw new Error('FRONTEND_URL must not use a loopback host in production.')
    }
  }

  return url.origin
}

function parseMongoUri(value) {
  const uri = value?.trim()
  if (!uri) return null

  if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
    throw new Error('MONGODB_URI must use the mongodb:// or mongodb+srv:// scheme.')
  }

  return uri
}

function parseSessionMaxAge(value) {
  const milliseconds = Number(value ?? 8 * 60 * 60 * 1000)
  if (!Number.isInteger(milliseconds) || milliseconds < 5 * 60 * 1000 || milliseconds > 30 * 24 * 60 * 60 * 1000) {
    throw new Error('SESSION_MAX_AGE_MS must be between 5 minutes and 30 days.')
  }
  return milliseconds
}

function parseCsrfHmacSecret(value) {
  const encoded = value?.trim()
  if (!encoded) {
    throw new Error('CSRF_HMAC_SECRET must be set to a base64-encoded 32-byte key.')
  }

  const secret = Buffer.from(encoded, 'base64')
  if (secret.length !== 32 || secret.toString('base64') !== encoded) {
    throw new Error('CSRF_HMAC_SECRET must be a base64-encoded 32-byte key.')
  }
  return secret
}

function parseClaimDataEncryptionKey(value, nodeEnv) {
  const encoded = value?.trim()
  if (!encoded) {
    if (nodeEnv === 'production') {
      throw new Error('CLAIM_DATA_ENCRYPTION_KEY must be set to a base64-encoded 32-byte key in production.')
    }
    return null
  }

  const key = Buffer.from(encoded, 'base64')
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    throw new Error('CLAIM_DATA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.')
  }
  return key
}

const nodeEnv = process.env.NODE_ENV ?? 'development'
if (!allowedEnvironments.has(nodeEnv)) {
  throw new Error('NODE_ENV must be development, test, or production.')
}

export const config = Object.freeze({
  port: parsePort(process.env.PORT),
  nodeEnv,
  frontendUrl: parseFrontendUrl(process.env.FRONTEND_URL, nodeEnv),
  mongodbUri: parseMongoUri(process.env.MONGODB_URI),
  sessionMaxAgeMs: parseSessionMaxAge(process.env.SESSION_MAX_AGE_MS),
  csrfHmacSecret: parseCsrfHmacSecret(process.env.CSRF_HMAC_SECRET),
  claimDataEncryptionKeyConfigured: Boolean(parseClaimDataEncryptionKey(process.env.CLAIM_DATA_ENCRYPTION_KEY, nodeEnv)),
  isProduction: nodeEnv === 'production',
})
