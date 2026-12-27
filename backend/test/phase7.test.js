import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canTransitionClaimStatus } from '../src/routes/admin.claim.routes.js'
import { PrizeClaim } from '../src/models/PrizeClaim.js'
import { decryptClaimData, encryptClaimData } from '../src/integrations/claims/claimData.crypto.js'

test('claim status transitions allow review and require fulfilment confirmation', () => {
  assert.equal(canTransitionClaimStatus('SUBMITTED', 'APPROVED'), true)
  assert.equal(canTransitionClaimStatus('APPROVED', 'FULFILLED'), true)
  assert.equal(canTransitionClaimStatus('FULFILLED', 'APPROVED'), false)
  assert.equal(canTransitionClaimStatus('REJECTED', 'FULFILLED'), false)
})

test('PrizeClaim model accepts the Phase 7 status enum', async () => {
  const claim = new PrizeClaim({
    winnerId: '507f1f77bcf86cd799439011',
    giveawayId: '507f1f77bcf86cd799439012',
    userId: 'test-user',
    status: 'APPROVED',
  })
  await assert.doesNotReject(claim.validate())
})

test('claim PII encryption round trips and rejects tampering', () => {
  const original = process.env.CLAIM_DATA_ENCRYPTION_KEY
  process.env.CLAIM_DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
  try {
    const encrypted = encryptClaimData({ email: 'winner@example.test' })
    assert.equal(encrypted.algorithm, 'aes-256-gcm')
    assert.deepEqual(decryptClaimData(encrypted), { email: 'winner@example.test' })
    assert.throws(() => decryptClaimData({ ...encrypted, authTag: Buffer.alloc(16).toString('base64') }))
  } finally {
    if (original === undefined) delete process.env.CLAIM_DATA_ENCRYPTION_KEY
    else process.env.CLAIM_DATA_ENCRYPTION_KEY = original
  }
})
