import { createApp } from './app.js'
import { config } from './config/env.js'
import {
  connectToDatabase,
  disconnectFromDatabase,
} from './config/database.js'

const app = createApp()
let server
let isShuttingDown = false

async function shutdown(signal) {
  if (isShuttingDown) return
  isShuttingDown = true
  console.info(`${signal} received; shutting down.`)

  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }

  await disconnectFromDatabase()
}

async function startServer() {
  if (config.isProduction && !config.mongodbUri) {
    console.error('MONGODB_URI is required in production.')
    process.exitCode = 1
    return
  }
  try {
    await connectToDatabase(config.mongodbUri)
  } catch {
    process.exitCode = 1
    return
  }

  server = app.listen(config.port, () => {
    console.info(`VELOOP Giveaway API listening on port ${config.port}.`)
  })
}

process.on('SIGINT', () => {
  shutdown('SIGINT').catch((error) => {
    console.error('Shutdown failed:', error.message)
    process.exitCode = 1
  })
})

process.on('SIGTERM', () => {
  shutdown('SIGTERM').catch((error) => {
    console.error('Shutdown failed:', error.message)
    process.exitCode = 1
  })
})

startServer()
