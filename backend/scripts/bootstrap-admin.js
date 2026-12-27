import 'dotenv/config'
import mongoose from 'mongoose'
import {
  createFirstAdmin,
  formatAdminBootstrapFailure,
  validateAdminBootstrapConfiguration,
} from '../src/services/adminBootstrap.js'

try {
  const configuration = validateAdminBootstrapConfiguration({
    name: process.env.APP_BOOTSTRAP_ADMIN_NAME,
    email: process.env.APP_BOOTSTRAP_ADMIN_EMAIL,
    password: process.env.APP_BOOTSTRAP_ADMIN_PASSWORD,
    mongodbUri: process.env.MONGODB_URI,
    databaseNameConfirmation: process.env.APP_BOOTSTRAP_DATABASE_NAME,
  })

  await mongoose.connect(configuration.mongodbUri, { serverSelectionTimeoutMS: 5000 })
  await createFirstAdmin({ configuration })
  console.info('Application administrator created successfully.')
  console.info('Remove APP_BOOTSTRAP_ADMIN_PASSWORD from the environment after bootstrap.')
} catch (error) {
  console.error(formatAdminBootstrapFailure(error))
  process.exitCode = 1
} finally {
  if (mongoose.connection.readyState !== 0) {
    try {
      await mongoose.disconnect()
    } catch {
      console.error('Administrator bootstrap cleanup failed (DATABASE_DISCONNECT_FAILED).')
      process.exitCode = 1
    }
  }
}
