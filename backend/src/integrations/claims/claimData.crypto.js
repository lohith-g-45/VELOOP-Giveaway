import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { ApiError } from '../../utils/apiError.js'

function getEncryptionKey() {
  const encodedKey = process.env.CLAIM_DATA_ENCRYPTION_KEY
  const key = encodedKey ? Buffer.from(encodedKey, 'base64') : null
  if (!key || key.length !== 32 || key.toString('base64') !== encodedKey) {
    throw new ApiError(503, 'CLAIM_STORAGE_UNAVAILABLE', 'Secure claim-data storage is not configured.')
  }
  return key
}

export function encryptClaimData(claimData) {
  const key = getEncryptionKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(claimData), 'utf8'),
    cipher.final(),
  ])
  return {
    version: 1,
    algorithm: 'aes-256-gcm',
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  }
}

export function decryptClaimData(envelope) {
  if (envelope?.version !== 1 || envelope.algorithm !== 'aes-256-gcm') {
    throw new ApiError(500, 'CLAIM_DATA_UNREADABLE', 'Stored claim data could not be read.')
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(envelope.iv, 'base64'),
  )
  decipher.setAuthTag(Buffer.from(envelope.authTag, 'base64'))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8')
  return JSON.parse(plaintext)
}
