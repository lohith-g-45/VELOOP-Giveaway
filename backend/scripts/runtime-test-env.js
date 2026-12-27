import { randomBytes } from 'node:crypto'

process.env.NODE_ENV = 'test'
process.env.CSRF_HMAC_SECRET = randomBytes(32).toString('base64')
