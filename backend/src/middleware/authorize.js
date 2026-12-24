import { ApiError } from '../utils/apiError.js'
import mongoose from 'mongoose'
import { AuditLog } from '../models/AuditLog.js'

export async function authorizeAdmin(req, res, next) {
  if (!req.auth?.roles.includes('ADMIN')) {
    if (mongoose.connection.readyState === 1) {
      await AuditLog.create({
        actorType: req.auth ? 'USER' : 'ANONYMOUS',
        actorId: req.auth?.userId || 'UNKNOWN',
        action: 'ADMIN_ACCESS_DENIED',
        targetType: 'ADMIN_ROUTE',
        targetId: req.originalUrl,
        result: 'DENIED',
        requestId: res.locals.requestId,
        details: {
          method: req.method,
        },
      })
    }
    next(new ApiError(403, 'FORBIDDEN', 'Administrator access is required.'))
    return
  }
  next()
}
