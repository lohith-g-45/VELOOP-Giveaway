import { Router } from 'express'
import mongoose from 'mongoose'
import { Giveaway } from '../models/Giveaway.js'
import { GiveawayWinner } from '../models/GiveawayWinner.js'
import { PrizeClaim } from '../models/PrizeClaim.js'
import { AuditLog } from '../models/AuditLog.js'
import { encryptClaimData } from '../integrations/claims/claimData.crypto.js'
import { authenticate } from '../middleware/authenticate.js'
import { ApiError } from '../utils/apiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { csrfProtection } from '../middleware/csrfProtection.js'

const router = Router()
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

function getClaimField(body, field, maxLength) {
  const value = body?.[field]
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new ApiError(422, 'INVALID_CLAIM', `A valid ${field} is required.`)
  }
  return value.trim()
}

function requireDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
  }
}

router.get('/:giveawayId/my-claim', authenticate, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const winner = await GiveawayWinner.findOne({
    giveawayId: req.params.giveawayId,
    userId: req.auth.userId,
    status: 'PUBLISHED',
  })
  if (!winner) {
    throw new ApiError(403, 'CLAIM_NOT_ALLOWED', 'You are not an eligible published winner.')
  }
  const claim = await PrizeClaim.findOne({ winnerId: winner._id }).lean()
  const giveaway = await Giveaway.findById(winner.giveawayId).select('prizes').lean()
  const prize = giveaway?.prizes?.find((item) => item._id.equals(winner.prizeId))
  return sendSuccess(res, claim ? {
    claimId: claim._id,
    status: claim.status,
    deadlineAt: claim.deadlineAt || winner.claimDeadlineAt || null,
    submittedAt: claim.submittedAt,
    prizeId: winner.prizeId,
    prizeType: prize?.prizeType || null,
  } : {
    status: 'NOT_SUBMITTED',
    deadlineAt: winner.claimDeadlineAt || null,
    prizeId: winner.prizeId,
    prizeType: prize?.prizeType || null,
  })
}))

router.post('/:giveawayId/claim', authenticate, csrfProtection, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const winner = await GiveawayWinner.findOne({
    giveawayId: req.params.giveawayId,
    userId: req.auth.userId,
    status: 'PUBLISHED',
  })
  if (!winner) {
    throw new ApiError(403, 'CLAIM_NOT_ALLOWED', 'You are not an eligible published winner.')
  }
  const existing = await PrizeClaim.findOne({ winnerId: winner._id })
  if (existing) {
    throw new ApiError(409, 'CLAIM_ALREADY_SUBMITTED', 'A claim already exists for this prize.')
  }
  if (winner.claimDeadlineAt && winner.claimDeadlineAt.getTime() <= Date.now()) {
    throw new ApiError(409, 'CLAIM_WINDOW_EXPIRED', 'The claim deadline has passed.')
  }

  const giveaway = await Giveaway.findById(winner.giveawayId)
  const prize = giveaway?.prizes.find((item) => item._id.equals(winner.prizeId))
  if (!prize) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'The awarded prize could not be found.')
  }

  let privateClaimData
  if (prize.prizeType === 'GIFT_CARD' || prize.prizeType === 'DIGITAL') {
    const email = getClaimField(req.body, 'email', 254)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(422, 'INVALID_CLAIM', 'A valid email is required.')
    }
    privateClaimData = { email }
  } else if (prize.prizeType === 'PHYSICAL') {
    privateClaimData = {
      fullName: getClaimField(req.body, 'fullName', 200),
      phone: getClaimField(req.body, 'phone', 50),
      address: getClaimField(req.body, 'address', 1000),
      city: getClaimField(req.body, 'city', 100),
      state: getClaimField(req.body, 'state', 100),
      pinCode: getClaimField(req.body, 'pinCode', 20),
      country: getClaimField(req.body, 'country', 100),
    }
  } else {
    privateClaimData = {}
  }

  const session = await mongoose.startSession()
  let submittedClaim
  try {
    await session.withTransaction(async () => {
      const [claim] = await PrizeClaim.create([{
        winnerId: winner._id,
        giveawayId: giveaway._id,
        userId: req.auth.userId,
        status: 'SUBMITTED',
        deadlineAt: winner.claimDeadlineAt || undefined,
        submittedAt: new Date(),
        privateClaimData: encryptClaimData(privateClaimData),
      }], { session })
      await AuditLog.create([{
        actorType: 'USER',
        actorId: req.auth.userId,
        action: 'PRIZE_CLAIM_SUBMITTED',
        targetType: 'PRIZE_CLAIM',
        targetId: claim._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: {
          giveawayId: giveaway._id.toString(),
          prizeType: prize.prizeType,
        },
      }], { session })
      submittedClaim = { claimId: claim._id, status: claim.status }
    })
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, 'CLAIM_ALREADY_SUBMITTED', 'A claim already exists for this prize.')
    }
    throw error
  } finally {
    await session.endSession()
  }
  return sendSuccess(res, {
    claimId: submittedClaim.claimId,
    status: submittedClaim.status,
  }, 201)
}))

export default router
