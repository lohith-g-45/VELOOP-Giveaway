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

const nodeEnv = process.env.NODE_ENV ?? 'development'
if (!allowedEnvironments.has(nodeEnv)) {
  throw new Error('NODE_ENV must be development, test, or production.')
}

export const config = Object.freeze({
  port: parsePort(process.env.PORT),
  nodeEnv,
  frontendUrl: parseFrontendUrl(process.env.FRONTEND_URL, nodeEnv),
  mongodbUri: parseMongoUri(process.env.MONGODB_URI),
  isProduction: nodeEnv === 'production',
})
