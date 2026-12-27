import mongoose from 'mongoose'
import { AdminBootstrapGuard } from '../models/AdminBootstrapGuard.js'
import { AuditLog } from '../models/AuditLog.js'
import { User } from '../models/User.js'
import { hashPassword, normalizeEmail, validatePassword } from './sessionAuth.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const safeErrorCategories = new Set([
  'MONGODB_URI_REQUIRED',
  'MONGODB_URI_INVALID',
  'ADMIN_NAME_INVALID',
  'ADMIN_EMAIL_INVALID',
  'ADMIN_PASSWORD_INVALID',
  'DATABASE_CONFIRMATION_REQUIRED',
  'DATABASE_CONFIRMATION_MISMATCH',
  'DATABASE_UNAVAILABLE',
  'ADMIN_ALREADY_EXISTS',
  'EMAIL_ALREADY_EXISTS',
  'BOOTSTRAP_ALREADY_COMPLETED',
  'TRANSACTION_FAILED',
  'DATA_VALIDATION_FAILED',
  'UNEXPECTED_ERROR',
])

export class AdminBootstrapError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

export function validateAdminBootstrapConfiguration(configuration) {
  const name = typeof configuration.name === 'string' ? configuration.name.trim() : ''
  const email = normalizeEmail(configuration.email)
  const password = configuration.password
  const mongodbUri = typeof configuration.mongodbUri === 'string' ? configuration.mongodbUri.trim() : ''
  const databaseNameConfirmation = typeof configuration.databaseNameConfirmation === 'string'
    ? configuration.databaseNameConfirmation.trim()
    : ''

  if (!mongodbUri) throw new AdminBootstrapError('MONGODB_URI_REQUIRED')
  if (!mongodbUri.startsWith('mongodb://') && !mongodbUri.startsWith('mongodb+srv://')) {
    throw new AdminBootstrapError('MONGODB_URI_INVALID')
  }
  if (name.length < 2 || name.length > 100) throw new AdminBootstrapError('ADMIN_NAME_INVALID')
  if (!emailPattern.test(email) || email.length > 254) throw new AdminBootstrapError('ADMIN_EMAIL_INVALID')
  if (validatePassword(password)) throw new AdminBootstrapError('ADMIN_PASSWORD_INVALID')
  if (!databaseNameConfirmation) throw new AdminBootstrapError('DATABASE_CONFIRMATION_REQUIRED')

  return { name, email, password, mongodbUri, databaseNameConfirmation }
}

export function getAdminBootstrapErrorCategory(error) {
  if (error instanceof AdminBootstrapError && safeErrorCategories.has(error.code)) {
    return error.code
  }
  if (error?.code === 11000) return 'BOOTSTRAP_ALREADY_COMPLETED'
  if (error?.hasErrorLabel?.('TransientTransactionError')
    || error?.hasErrorLabel?.('UnknownTransactionCommitResult')) {
    return 'TRANSACTION_FAILED'
  }
  if (error?.name === 'ValidationError') return 'DATA_VALIDATION_FAILED'
  if ([
    'MongoNetworkError',
    'MongoServerSelectionError',
    'MongooseServerSelectionError',
  ].includes(error?.name)) {
    return 'DATABASE_UNAVAILABLE'
  }
  return 'UNEXPECTED_ERROR'
}

export function formatAdminBootstrapFailure(error) {
  return `Administrator bootstrap failed (${getAdminBootstrapErrorCategory(error)}).`
}

export async function createFirstAdmin({
  configuration,
  connection = mongoose.connection,
  UserModel = User,
  AuditLogModel = AuditLog,
  GuardModel = AdminBootstrapGuard,
  passwordHasher = hashPassword,
}) {
  const { name, email, password, databaseNameConfirmation } = configuration
  const actualDatabaseName = connection.db?.databaseName
  if (!actualDatabaseName) throw new AdminBootstrapError('DATABASE_UNAVAILABLE')
  if (databaseNameConfirmation !== actualDatabaseName) {
    throw new AdminBootstrapError('DATABASE_CONFIRMATION_MISMATCH')
  }

  const session = await connection.startSession()
  let createdAdmin
  try {
    await session.withTransaction(async () => {
      await GuardModel.create([{
        _id: 'first-admin',
        createdAt: new Date(),
      }], { session })

      const existingAdmin = await UserModel.findOne({ roles: 'ADMIN' }).session(session)
      if (existingAdmin) throw new AdminBootstrapError('ADMIN_ALREADY_EXISTS')

      const existingUser = await UserModel.findOne({ email }).session(session)
      if (existingUser) throw new AdminBootstrapError('EMAIL_ALREADY_EXISTS')

      const passwordHash = await passwordHasher(password)
      const [admin] = await UserModel.create([{
        name,
        email,
        passwordHash,
        roles: ['USER', 'ADMIN'],
        accountStatus: 'ACTIVE',
        emailVerified: false,
      }], { session })

      await AuditLogModel.create([{
        actorType: 'ADMIN',
        actorId: admin._id.toString(),
        action: 'APPLICATION_ADMIN_BOOTSTRAPPED',
        targetType: 'USER',
        targetId: admin._id.toString(),
        result: 'SUCCESS',
        requestId: 'cli-bootstrap',
        details: { method: 'secure-environment-bootstrap' },
      }], { session })

      createdAdmin = { id: admin._id.toString() }
    })
  } catch (error) {
    if (error?.code === 11000) {
      if (error.keyPattern?.email || error.keyValue?.email) {
        throw new AdminBootstrapError('EMAIL_ALREADY_EXISTS')
      }
      throw new AdminBootstrapError('BOOTSTRAP_ALREADY_COMPLETED')
    }
    throw error
  } finally {
    await session.endSession()
  }

  return createdAdmin
}
