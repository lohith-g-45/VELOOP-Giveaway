import mongoose from 'mongoose'

export function getDatabaseStatus(readyState = mongoose.connection.readyState) {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  }

  return states[readyState] ?? 'unknown'
}

export async function connectToDatabase(uri) {
  if (!uri) {
    console.warn('MONGODB_URI is not configured; starting in health-only mode.')
    return false
  }

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
    console.info('MongoDB connection established.')
    return true
  } catch (error) {
    console.error('MongoDB connection failed.')
    throw error
  }
}

export async function disconnectFromDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
  }
}
