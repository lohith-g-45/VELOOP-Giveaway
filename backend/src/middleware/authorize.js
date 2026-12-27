import { ApiError } from '../utils/apiError.js'
import mongoose from 'mongoose'
import { AuditLog } from '../models/AuditLog.js'

export async function authorizeAdmin(req, res, next) {
  if (!Array.isArray(req.auth?.roles) || !req.auth.roles.includes('ADMIN')) {
    if (mongoose.connection.readyState === 1) {
      try {
        await AuditLog.create({
          actorType: req.auth ? 'USER' : 'ANONYMOUS',
          actorId: req.auth?.userId || 'UNKNOWN',
          action: 'ADMIN_ACCESS_DENIED',
          targetType: 'ADMIN_ROUTE',
          targetId: req.originalUrl,
          result: 'FAILURE',
          requestId: res.locals.requestId,
          details: {
            method: req.method,
          },
        })
      } catch (error) {
        console.error(`[${res.locals.requestId}] Authorization denial audit failed (${error?.name || 'Error'}).`)
      }
    }
    next(new ApiError(403, 'FORBIDDEN', 'Administrator access is required.'))
    return
  }
  next()
}
