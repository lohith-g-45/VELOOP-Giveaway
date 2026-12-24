import { Router } from 'express'
import mongoose from 'mongoose'
import { AuditLog } from '../models/AuditLog.js'
import { PrizeClaim } from '../models/PrizeClaim.js'
import { authenticate } from '../middleware/authenticate.js'
import { authorizeAdmin } from '../middleware/authorize.js'
import { ApiError } from '../utils/apiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

const router = Router()
const allowedTransitions = {
  SUBMITTED: new Set(['PROCESSING', 'COMPLETED', 'EXPIRED']),
  PROCESSING: new Set(['COMPLETED', 'EXPIRED']),
  COMPLETED: new Set(),
  EXPIRED: new Set(),
}
const claimStatuses = new Set(Object.keys(allowedTransitions))
for (const transitions of Object.values(allowedTransitions)) {
  for (const status of transitions) claimStatuses.add(status)
}

router.use(authenticate)
router.use(authorizeAdmin)

router.patch('/:claimId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.claimId)) {
    throw new ApiError(400, 'INVALID_CLAIM_ID', 'Claim ID is invalid.')
  }
  if (
    !req.body
    || typeof req.body !== 'object'
    || Array.isArray(req.body)
    || Object.keys(req.body).some((key) => key !== 'status')
    || typeof req.body.status !== 'string'
  ) {
    throw new ApiError(422, 'INVALID_CLAIM', 'Only a valid claim status may be updated.')
  }
  if (!claimStatuses.has(req.body.status)) {
    throw new ApiError(422, 'INVALID_CLAIM', 'Claim status is invalid.')
  }
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
  }

  const session = await mongoose.startSession()
  let updatedClaim
  try {
    await session.withTransaction(async () => {
      const claim = await PrizeClaim.findById(req.params.claimId).session(session)
      if (!claim) {
        throw new ApiError(404, 'CLAIM_NOT_FOUND', 'Claim was not found.')
      }
      if (!allowedTransitions[claim.status]?.has(req.body.status)) {
        throw new ApiError(409, 'INVALID_CLAIM_TRANSITION', 'The requested claim status transition is not allowed.')
      }

      const previousStatus = claim.status
      claim.status = req.body.status
      claim.statusHistory.push({
        status: claim.status,
        changedAt: new Date(),
      })
      await claim.save({ session })
      await AuditLog.create([{
        actorType: 'ADMIN',
        actorId: req.auth.userId,
        action: 'PRIZE_CLAIM_STATUS_UPDATED',
        targetType: 'PRIZE_CLAIM',
        targetId: claim._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: {
          previousStatus,
          status: claim.status,
          giveawayId: claim.giveawayId.toString(),
        },
      }], { session })
      updatedClaim = { claimId: claim._id, status: claim.status }
    })
  } finally {
    await session.endSession()
  }

  return sendSuccess(res, updatedClaim)
}))

export default router
