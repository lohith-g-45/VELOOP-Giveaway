import mongoose from 'mongoose'
import { ApiError } from '../utils/apiError.js'

export function databaseAvailable(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    next(new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.'))
    return
  }
  next()
}
