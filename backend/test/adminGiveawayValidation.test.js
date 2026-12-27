import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canTransitionGiveawayStatus, validateGiveawayPayload } from '../src/routes/admin.giveaway.routes.js'

function validPayload(overrides = {}) {
  return {
    title: 'Test giveaway',
    slug: 'test-giveaway',
    description: 'A test giveaway.',
    startAt: '2030-01-01T10:00:00.000Z',
    endAt: '2030-01-02T10:00:00.000Z',
    prizes: [{
      name: 'Test prize',
      prizeType: 'PHYSICAL',
      entryCurrency: 'VEs',
      entryAmount: 10,
      winnerCount: 1,
    }],
    ...overrides,
  }
}

test('create payload validation accepts a valid draft giveaway', () => {
  assert.doesNotThrow(() => validateGiveawayPayload(validPayload()))
})

test('create payload validation rejects invalid dates and prizes', () => {
  assert.throws(
    () => validateGiveawayPayload(validPayload({ endAt: '2029-01-01T10:00:00.000Z' })),
    (error) => error.statusCode === 422,
  )
  assert.throws(
    () => validateGiveawayPayload(validPayload({ prizes: [{ name: '', prizeType: 'UNKNOWN', entryCurrency: 'USD', entryAmount: -1, winnerCount: 0 }] })),
    (error) => error.statusCode === 422,
  )
})

test('new giveaways cannot be created outside draft status', () => {
  assert.throws(
    () => validateGiveawayPayload(validPayload({ status: 'ACTIVE' })),
    (error) => error.statusCode === 422,
  )
})

test('slug and required fields are validated', () => {
  assert.throws(
    () => validateGiveawayPayload(validPayload({ slug: 'Bad Slug!' })),
    (error) => error.statusCode === 422,
  )
  assert.throws(
    () => validateGiveawayPayload(validPayload({ prizes: [] })),
    (error) => error.statusCode === 422,
  )
})

test('update payload rejects malformed title, slug, and description', () => {
  assert.throws(
    () => validateGiveawayPayload({ title: '   ' }, true),
    (error) => error.statusCode === 422,
  )
  assert.throws(
    () => validateGiveawayPayload({ slug: 'Invalid Slug' }, true),
    (error) => error.statusCode === 422,
  )
  assert.throws(
    () => validateGiveawayPayload({ description: '' }, true),
    (error) => error.statusCode === 422,
  )
})

test('lifecycle transitions reject accidental direct publication', () => {
  assert.equal(canTransitionGiveawayStatus('DRAFT', 'DRAFT'), true)
  assert.equal(canTransitionGiveawayStatus('DRAFT', 'UPCOMING'), true)
  assert.equal(canTransitionGiveawayStatus('DRAFT', 'ACTIVE'), false)
  assert.equal(canTransitionGiveawayStatus('ACTIVE', 'ENDED'), true)
  assert.equal(canTransitionGiveawayStatus('ENDED', 'UPCOMING'), false)
  assert.equal(canTransitionGiveawayStatus('ARCHIVED', 'DRAFT'), false)
})
