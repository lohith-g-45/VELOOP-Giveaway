import { Router } from 'express'
import mongoose from 'mongoose'
import { AuditLog } from '../models/AuditLog.js'
import { PrizeClaim } from '../models/PrizeClaim.js'
import { authenticate } from '../middleware/authenticate.js'
import { authorizeAdmin } from '../middleware/authorize.js'
import { ApiError } from '../utils/apiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { csrfProtection } from '../middleware/csrfProtection.js'
import { decryptClaimData } from '../integrations/claims/claimData.crypto.js'

const router = Router()
const allowedTransitions = {
  NOT_SUBMITTED: new Set([]),
  PENDING: new Set(['APPROVED', 'REJECTED', 'PROCESSING', 'EXPIRED']),
  SUBMITTED: new Set(['APPROVED', 'REJECTED', 'PROCESSING', 'COMPLETED', 'EXPIRED']),
  PROCESSING: new Set(['APPROVED', 'REJECTED', 'COMPLETED', 'EXPIRED']),
  APPROVED: new Set(['FULFILLED', 'REJECTED', 'EXPIRED']),
  REJECTED: new Set(),
  COMPLETED: new Set(['FULFILLED', 'EXPIRED']),
  FULFILLED: new Set(),
  EXPIRED: new Set(),
}
const claimStatuses = new Set(Object.keys(allowedTransitions))
for (const transitions of Object.values(allowedTransitions)) {
  for (const status of transitions) claimStatuses.add(status)
}

export function canTransitionClaimStatus(currentStatus, nextStatus) {
  return Boolean(allowedTransitions[currentStatus]?.has(nextStatus))
}

router.use(authenticate)
router.use(csrfProtection)
router.use(authorizeAdmin)

router.get('/', asyncHandler(async (req, res) => {
    if (mongoose.connection.readyState !== 1) {
      throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
    }
    const page = req.query.page === undefined ? 1 : Number(req.query.page)
    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit)
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError(400, 'INVALID_PAGINATION', 'Page must be a positive integer and limit must be between 1 and 100.')
    }
    const filter = {}
    if (req.query.status !== undefined) {
      if (!claimStatuses.has(req.query.status)) {
        throw new ApiError(400, 'INVALID_STATUS', 'Claim status is invalid.')
      }
      filter.status = req.query.status
    }
    const [items, total] = await Promise.all([
      PrizeClaim.find(filter)
        .select('_id giveawayId winnerId userId status deadlineAt submittedAt statusHistory createdAt updatedAt')
        .sort({ submittedAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      PrizeClaim.countDocuments(filter),
    ])
    return sendSuccess(res, {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  }))

  router.get('/:claimId', asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.claimId)) {
      throw new ApiError(400, 'INVALID_CLAIM_ID', 'Claim ID is invalid.')
    }
    if (mongoose.connection.readyState !== 1) {
      throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
    }
    const claim = await PrizeClaim.findById(req.params.claimId)
      .select('+privateClaimData')
      .lean()
    if (!claim) {
      throw new ApiError(404, 'CLAIM_NOT_FOUND', 'Claim was not found.')
    }
    let claimData
    try {
      claimData = claim.privateClaimData ? decryptClaimData(claim.privateClaimData) : null
    } catch {
      throw new ApiError(422, 'CLAIM_DATA_UNREADABLE', 'Stored claim data could not be decrypted.')
    }
    const { privateClaimData, ...safeClaim } = claim
    return sendSuccess(res, { ...safeClaim, claimData })
  }))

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
      if (req.body.status === 'FULFILLED' && claim.status !== 'APPROVED' && claim.status !== 'COMPLETED') {
        throw new ApiError(409, 'INVALID_CLAIM_TRANSITION', 'Fulfilment requires an approved or completed claim.')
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
        action: req.body.status === 'APPROVED'
          ? 'PRIZE_CLAIM_APPROVED'
          : req.body.status === 'REJECTED'
            ? 'PRIZE_CLAIM_REJECTED'
            : req.body.status === 'FULFILLED'
              ? 'PRIZE_CLAIM_FULFILLED'
              : 'PRIZE_CLAIM_STATUS_UPDATED',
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
