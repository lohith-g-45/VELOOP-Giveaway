import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { buildPublicRegistrationUser } from '../src/routes/auth.routes.js'
import {
  AdminBootstrapError,
  createFirstAdmin,
  formatAdminBootstrapFailure,
  getAdminBootstrapErrorCategory,
  validateAdminBootstrapConfiguration,
} from '../src/services/adminBootstrap.js'
import { verifyPassword } from '../src/services/sessionAuth.js'

const validConfiguration = {
  name: 'Bootstrap Administrator',
  email: 'Admin@Example.invalid',
  password: 'StrongPass123',
  mongodbUri: 'mongodb+srv://local-test.invalid/velop_giveaway',
  databaseNameConfirmation: 'velop_giveaway',
}

function makeHarness({
  databaseName = 'velop_giveaway',
  users = [],
  failAudit = false,
  duplicateGuard = false,
  duplicateUserEmail = false,
} = {}) {
  const committed = {
    users: users.map((user) => ({ ...user, roles: [...user.roles] })),
    audits: [],
    guards: new Set(),
  }
  let activeState
  let transactionTail = Promise.resolve()
  let sessionStarts = 0

  function cloneState(state) {
    return {
      users: state.users.map((user) => ({ ...user, roles: [...user.roles] })),
      audits: state.audits.map((audit) => ({ ...audit })),
      guards: new Set(state.guards),
    }
  }

  const connection = {
    db: { databaseName },
    get sessionStarts() { return sessionStarts },
    async startSession() {
      sessionStarts += 1
      return {
        async withTransaction(callback) {
          let release
          const previous = transactionTail
          transactionTail = new Promise((resolve) => { release = resolve })
          await previous
          activeState = cloneState(committed)
          try {
            const result = await callback()
            committed.users = activeState.users
            committed.audits = activeState.audits
            committed.guards = activeState.guards
            return result
          } finally {
            activeState = undefined
            release()
          }
        },
        async endSession() {},
      }
    },
  }

  const GuardModel = {
    async create(documents) {
      const [document] = documents
      if (duplicateGuard || activeState.guards.has(document._id)) {
        const error = new Error('Duplicate key for isolated guard fixture')
        error.code = 11000
        throw error
      }
      activeState.guards.add(document._id)
      return documents
    },
  }

  const UserModel = {
    findOne(filter) {
      return {
        async session() {
          return activeState.users.find((user) => (
            filter.roles ? user.roles.includes(filter.roles) : user.email === filter.email
          )) || null
        },
      }
    },
    async create(documents) {
      if (duplicateUserEmail) {
        const error = new Error('Duplicate key for isolated email fixture')
        error.code = 11000
        error.keyPattern = { email: 1 }
        throw error
      }
      const created = documents.map((document) => {
        const id = randomUUID()
        const user = { ...document, _id: id }
        activeState.users.push(user)
        return { ...user, _id: { toString: () => id } }
      })
      return created
    },
  }

  const AuditLogModel = {
    async create(documents) {
      if (failAudit) throw new Error('Audit storage unavailable; sensitive fixture text')
      activeState.audits.push(...documents)
      return documents
    },
  }

  return {
    connection,
    UserModel,
    AuditLogModel,
    GuardModel,
    state: committed,
  }
}

function create(harness, configuration = validConfiguration) {
  return createFirstAdmin({
    configuration: validateAdminBootstrapConfiguration(configuration),
    connection: harness.connection,
    UserModel: harness.UserModel,
    AuditLogModel: harness.AuditLogModel,
    GuardModel: harness.GuardModel,
  })
}

test('bootstrap validates configuration without exposing values', () => {
  const normalized = validateAdminBootstrapConfiguration(validConfiguration)
  assert.equal(normalized.email, 'admin@example.invalid')
  assert.equal(normalized.databaseNameConfirmation, 'velop_giveaway')

  for (const [patch, code] of [
    [{ mongodbUri: '' }, 'MONGODB_URI_REQUIRED'],
    [{ mongodbUri: 'https://not-mongodb.invalid' }, 'MONGODB_URI_INVALID'],
    [{ name: ' ' }, 'ADMIN_NAME_INVALID'],
    [{ email: 'not-an-email' }, 'ADMIN_EMAIL_INVALID'],
    [{ password: 'weak' }, 'ADMIN_PASSWORD_INVALID'],
    [{ databaseNameConfirmation: '' }, 'DATABASE_CONFIRMATION_REQUIRED'],
  ]) {
    assert.throws(
      () => validateAdminBootstrapConfiguration({ ...validConfiguration, ...patch }),
      (error) => error instanceof AdminBootstrapError && error.code === code,
    )
  }
})

test('bootstrap creates one hashed administrator and audit entry transactionally', async () => {
  const harness = makeHarness()
  const configuration = validateAdminBootstrapConfiguration(validConfiguration)
  const admin = await create(harness, configuration)
  const storedAdmin = harness.state.users[0]

  assert.ok(admin.id)
  assert.deepEqual(storedAdmin.roles, ['USER', 'ADMIN'])
  assert.equal(storedAdmin.accountStatus, 'ACTIVE')
  assert.equal(storedAdmin.emailVerified, false)
  assert.notEqual(storedAdmin.passwordHash, configuration.password)
  assert.equal(await verifyPassword(configuration.password, storedAdmin.passwordHash), true)
  assert.equal(harness.state.audits.length, 1)
  assert.equal(harness.state.audits[0].actorId, admin.id)
  assert.equal(harness.state.audits[0].action, 'APPLICATION_ADMIN_BOOTSTRAPPED')
  assert.equal(harness.state.guards.has('first-admin'), true)
})

test('bootstrap rejects an existing administrator and rolls back its guard', async () => {
  const harness = makeHarness({
    users: [{ _id: 'existing-admin', email: 'existing@example.invalid', roles: ['USER', 'ADMIN'] }],
  })

  await assert.rejects(create(harness), (error) => error.code === 'ADMIN_ALREADY_EXISTS')
  assert.equal(harness.state.users.length, 1)
  assert.equal(harness.state.audits.length, 0)
  assert.equal(harness.state.guards.size, 0)
})

test('bootstrap refuses to promote an existing USER account', async () => {
  const harness = makeHarness({
    users: [{ _id: 'existing-user', email: 'admin@example.invalid', roles: ['USER'] }],
  })

  await assert.rejects(create(harness), (error) => error.code === 'EMAIL_ALREADY_EXISTS')
  assert.deepEqual(harness.state.users[0].roles, ['USER'])
  assert.equal(harness.state.audits.length, 0)
  assert.equal(harness.state.guards.size, 0)
})

test('database name confirmation must match before a transaction starts', async () => {
  const harness = makeHarness({ databaseName: 'another_database' })

  await assert.rejects(
    create(harness),
    (error) => error.code === 'DATABASE_CONFIRMATION_MISMATCH',
  )
  assert.equal(harness.connection.sessionStarts, 0)
  assert.equal(harness.state.users.length, 0)
})

test('audit failure rolls back administrator and singleton guard creation', async () => {
  const harness = makeHarness({ failAudit: true })

  await assert.rejects(create(harness))
  assert.equal(harness.state.users.length, 0)
  assert.equal(harness.state.audits.length, 0)
  assert.equal(harness.state.guards.size, 0)
})

test('concurrent bootstrap attempts allow only one commit', async () => {
  const harness = makeHarness()
  const results = await Promise.allSettled([create(harness), create(harness)])

  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1)
  const rejected = results.find((result) => result.status === 'rejected')
  assert.equal(getAdminBootstrapErrorCategory(rejected.reason), 'BOOTSTRAP_ALREADY_COMPLETED')
  assert.equal(harness.state.users.length, 1)
  assert.equal(harness.state.audits.length, 1)
  assert.equal(harness.state.guards.size, 1)
})

test('duplicate-key guard acquisition is handled with a safe category', async () => {
  const harness = makeHarness({ duplicateGuard: true })

  await assert.rejects(create(harness), (error) => {
    assert.equal(getAdminBootstrapErrorCategory(error), 'BOOTSTRAP_ALREADY_COMPLETED')
    return true
  })
  assert.equal(harness.state.users.length, 0)
  assert.equal(harness.state.audits.length, 0)
})

test('duplicate email keys are reported as an existing account without exposing it', async () => {
  const harness = makeHarness({ duplicateUserEmail: true })

  await assert.rejects(create(harness), (error) => {
    assert.equal(error.code, 'EMAIL_ALREADY_EXISTS')
    return true
  })
  assert.equal(harness.state.users.length, 0)
  assert.equal(harness.state.audits.length, 0)
  assert.equal(harness.state.guards.size, 0)
})

test('bootstrap errors do not print raw driver messages or secrets', () => {
  const secretText = 'synthetic-private-diagnostic-sentinel'
  const message = formatAdminBootstrapFailure(new Error(secretText))

  assert.equal(message, 'Administrator bootstrap failed (UNEXPECTED_ERROR).')
  assert.equal(message.includes(secretText), false)
})

test('public registration ignores client-supplied ADMIN roles', () => {
  const registration = buildPublicRegistrationUser({
    name: 'Public User',
    email: 'public@example.invalid',
    passwordHash: 'already-hashed-test-value',
    roles: ['ADMIN'],
  })

  assert.deepEqual(registration.roles, ['USER'])
  assert.equal(registration.accountStatus, 'ACTIVE')
  assert.equal(registration.emailVerified, false)
})
