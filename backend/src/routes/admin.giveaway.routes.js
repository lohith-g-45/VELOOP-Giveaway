import { Router } from 'express'
import mongoose from 'mongoose'
import { Giveaway } from '../models/Giveaway.js'
import { GiveawayParticipation } from '../models/GiveawayParticipation.js'
import { GiveawayWinner } from '../models/GiveawayWinner.js'
import { AuditLog } from '../models/AuditLog.js'
import { authenticate } from '../middleware/authenticate.js'
import { authorizeAdmin } from '../middleware/authorize.js'
import { ApiError } from '../utils/apiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'
import { deriveGiveawayStatus } from '../utils/lifecycle.js'
const router = Router()
router.use(authenticate)
router.use(authorizeAdmin)

const statuses = new Set(['DRAFT', 'UPCOMING', 'ACTIVE', 'ENDED', 'ARCHIVED'])
function requireDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
  }
}
const allowedTransitions = {
  DRAFT: new Set(['UPCOMING', 'ARCHIVED']),
  UPCOMING: new Set(['DRAFT', 'ACTIVE', 'ARCHIVED']),
  ACTIVE: new Set(['ENDED', 'ARCHIVED']),
  ENDED: new Set(['ARCHIVED']),
  ARCHIVED: new Set([]),
}

function isSafelyMaskedDisplayId(value) {
  return typeof value === 'string'
    && value.length <= 100
    && /^[A-Za-z0-9]{0,2}[*•]{2,}[A-Za-z0-9]{0,2}$/.test(value)
}

export function canPublishWinners(giveaway, now = Date.now()) {
  const effectiveStatus = deriveGiveawayStatus(giveaway, now)
  return (effectiveStatus === 'ENDED' || effectiveStatus === 'ARCHIVED')
    && giveaway.endAt.getTime() <= now
}

function validateGiveawayPayload(body, isUpdate = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(422, 'INVALID_GIVEAWAY', 'Giveaway payload is invalid.')
  }
  if (body.winnersPublished !== undefined || body.winnersFinalizedAt !== undefined) {
    throw new ApiError(422, 'INVALID_GIVEAWAY', 'Winner publication state is managed by the winner workflow.')
  }
  if (!isUpdate) {
    for (const field of ['title', 'slug', 'description', 'startAt', 'endAt', 'prizes']) {
      if (body[field] === undefined) {
        throw new ApiError(422, 'INVALID_GIVEAWAY', `Missing required field: ${field}.`)
      }
    }
  }
  if (body.status !== undefined && !statuses.has(body.status)) {
    throw new ApiError(422, 'INVALID_STATUS_TRANSITION', 'Giveaway status is invalid.')
  }
  if (body.startAt !== undefined && Number.isNaN(Date.parse(body.startAt))) {
    throw new ApiError(422, 'INVALID_GIVEAWAY', 'Start date is invalid.')
  }
  if (body.endAt !== undefined && Number.isNaN(Date.parse(body.endAt))) {
    throw new ApiError(422, 'INVALID_GIVEAWAY', 'End date is invalid.')
  }
  if (body.startAt !== undefined && body.endAt !== undefined && Date.parse(body.endAt) <= Date.parse(body.startAt)) {
    throw new ApiError(422, 'INVALID_GIVEAWAY', 'End date must be after the start date.')
  }
  if (body.prizes !== undefined) {
    if (!Array.isArray(body.prizes) || body.prizes.length === 0) {
      throw new ApiError(422, 'INVALID_GIVEAWAY', 'At least one prize is required.')
    }
  }
}

router.post('/', asyncHandler(async (req, res) => {
  validateGiveawayPayload(req.body)
  requireDatabase()
  const fields = ['title', 'slug', 'description', 'status', 'startAt', 'endAt', 'eligibility', 'rules', 'prizes']
  const configuration = {}
  for (const field of fields) {
    if (req.body[field] !== undefined) configuration[field] = req.body[field]
  }
  const session = await mongoose.startSession()
  let giveaway
  try {
    await session.withTransaction(async () => {
      const [createdGiveaway] = await Giveaway.create([configuration], { session })
      giveaway = createdGiveaway
      await AuditLog.create([{
        actorType: 'ADMIN',
        actorId: req.auth.userId,
        action: 'GIVEAWAY_CREATED',
        targetType: 'GIVEAWAY',
        targetId: giveaway._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: { status: giveaway.status, slug: giveaway.slug },
      }], { session })
    })
  } finally {
    await session.endSession()
  }
  return sendSuccess(res, giveaway.toObject(), 201)
}))

router.patch('/:giveawayId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  validateGiveawayPayload(req.body, true)
  requireDatabase()
  const allowed = ['title', 'slug', 'description', 'status', 'startAt', 'endAt', 'eligibility', 'rules', 'prizes']
  const update = {}
  for (const key of allowed) {
    if (req.body[key] !== undefined) update[key] = req.body[key]
  }
  if (Object.keys(update).length === 0) {
    throw new ApiError(422, 'INVALID_GIVEAWAY', 'No supported fields were provided.')
  }
  const session = await mongoose.startSession()
  let existing
  try {
    await session.withTransaction(async () => {
      existing = await Giveaway.findById(req.params.giveawayId).session(session)
      if (!existing) {
        throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
      }
      const startAt = update.startAt ?? existing.startAt
      const endAt = update.endAt ?? existing.endAt
      if (endAt <= startAt) {
        throw new ApiError(409, 'INVALID_STATE_TRANSITION', 'End date must be after the start date.')
      }
      if (update.status !== undefined && update.status !== existing.status &&
          !allowedTransitions[existing.status]?.has(update.status)) {
        throw new ApiError(409, 'INVALID_STATE_TRANSITION', 'The requested giveaway status transition is not allowed.')
      }
      const previousStatus = existing.status
      Object.assign(existing, update)
      await existing.validate()
      await existing.save({ session })
      await AuditLog.create([{
        actorType: 'ADMIN',
        actorId: req.auth.userId,
        action: 'GIVEAWAY_UPDATED',
        targetType: 'GIVEAWAY',
        targetId: existing._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: {
          changedFields: Object.keys(update),
          previousStatus,
          status: existing.status,
        },
      }], { session })
    })
  } finally {
    await session.endSession()
  }
  return sendSuccess(res, existing.toObject())
}))

router.post('/:giveawayId/prizes', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const session = await mongoose.startSession()
  let addedPrize
  try {
    await session.withTransaction(async () => {
      const giveaway = await Giveaway.findById(req.params.giveawayId).session(session)
      if (!giveaway) {
        throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
      }
      giveaway.prizes.push(req.body)
      try {
        await giveaway.validate()
      } catch {
        throw new ApiError(422, 'INVALID_PRIZE', 'Prize payload is invalid.')
      }
      addedPrize = giveaway.prizes[giveaway.prizes.length - 1]
      await giveaway.save({ session })
      await AuditLog.create([{
        actorType: 'ADMIN',
        actorId: req.auth.userId,
        action: 'GIVEAWAY_PRIZE_ADDED',
        targetType: 'GIVEAWAY',
        targetId: giveaway._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: {
          prizeId: addedPrize._id.toString(),
          prizeType: addedPrize.prizeType,
        },
      }], { session })
    })
  } finally {
    await session.endSession()
  }
  return sendSuccess(res, addedPrize.toObject(), 201)
}))

router.post('/:giveawayId/winners', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  if (!Array.isArray(req.body?.winners) || req.body.winners.length === 0 || req.body.winners.length > 1000) {
    throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'At least one winner is required.')
  }
  if (typeof req.body.selectionMethod !== 'string' || !req.body.selectionMethod.trim() || req.body.selectionMethod.length > 200) {
    throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'A selection method record is required.')
  }
  if (
    req.body.selectionRunReference !== undefined
    && (typeof req.body.selectionRunReference !== 'string' || req.body.selectionRunReference.length > 200)
  ) {
    throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'Selection run reference is invalid.')
  }
  if (
    req.body.claimDeadlineAt !== undefined
    && (typeof req.body.claimDeadlineAt !== 'string' || Number.isNaN(Date.parse(req.body.claimDeadlineAt)))
  ) {
    throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'Claim deadline is invalid.')
  }
  if (
    req.body.claimDeadlineAt !== undefined
    && Date.parse(req.body.claimDeadlineAt) <= Date.now()
  ) {
    throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'Claim deadline must be in the future.')
  }

  const seenWinners = new Set()
  const winners = req.body.winners.map((winnerPayload) => {
    if (
      typeof winnerPayload?.userId !== 'string'
      || !winnerPayload.userId.trim()
      || winnerPayload.userId.length > 200
      || !mongoose.isValidObjectId(winnerPayload.prizeId)
    ) {
      throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'Winner user and prize identifiers are required.')
    }
    if (
      winnerPayload.publicDisplayId !== undefined
      && !isSafelyMaskedDisplayId(winnerPayload.publicDisplayId)
    ) {
      throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'Public winner identifiers must be masked.')
    }
    const userId = winnerPayload.userId.trim()
    const key = `${winnerPayload.prizeId}:${userId}`
    if (seenWinners.has(key)) {
      throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'A winner cannot be listed more than once for the same prize.')
    }
    seenWinners.add(key)
    return {
      userId,
      prizeId: winnerPayload.prizeId,
      publicDisplayId: winnerPayload.publicDisplayId?.trim(),
    }
  })

  requireDatabase()
  const session = await mongoose.startSession()
  let publishedWinners = []
  try {
    await session.withTransaction(async () => {
      const giveaway = await Giveaway.findById(req.params.giveawayId).session(session)
      if (!giveaway) {
        throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
      }
      if (giveaway.winnersPublished) {
        throw new ApiError(409, 'WINNERS_ALREADY_PUBLISHED', 'Winners have already been published.')
      }
      if (!canPublishWinners(giveaway)) {
        throw new ApiError(409, 'WINNERS_NOT_ALLOWED', 'Winners may only be published after the giveaway ends.')
      }

      const prizeCounts = new Map()
      for (const winner of winners) {
        const prize = giveaway.prizes.find((item) => item._id.equals(winner.prizeId))
        if (!prize) {
          throw new ApiError(422, 'INVALID_PRIZE', 'Winner prize is not associated with this giveaway.')
        }
        const count = (prizeCounts.get(winner.prizeId) || 0) + 1
        prizeCounts.set(winner.prizeId, count)
        if (count > prize.winnerCount) {
          throw new ApiError(409, 'WINNER_LIMIT_EXCEEDED', 'The configured winner limit is exceeded.')
        }
        const participation = await GiveawayParticipation.findOne({
          giveawayId: giveaway._id,
          prizeId: prize._id,
          userId: winner.userId,
          status: 'CONFIRMED',
        }).session(session)
        if (!participation) {
          throw new ApiError(422, 'INVALID_WINNER', 'Every winner must have confirmed participation.')
        }
      }

      for (const [prizeId, count] of prizeCounts) {
        const prize = giveaway.prizes.find((item) => item._id.equals(prizeId))
        const existingCount = await GiveawayWinner.countDocuments({
          giveawayId: giveaway._id,
          prizeId,
        }).session(session)
        if (existingCount + count > prize.winnerCount) {
          throw new ApiError(409, 'WINNER_LIMIT_EXCEEDED', 'The configured winner limit is exceeded.')
        }
      }

      const created = await GiveawayWinner.create(
        winners.map((winner) => ({
          giveawayId: giveaway._id,
          prizeId: winner.prizeId,
          userId: winner.userId,
          publicDisplayId: winner.publicDisplayId,
          selectionMethod: req.body.selectionMethod.trim(),
          claimDeadlineAt: req.body.claimDeadlineAt ? new Date(req.body.claimDeadlineAt) : undefined,
          status: 'PUBLISHED',
          selectionRunReference: req.body.selectionRunReference?.trim(),
        })),
        { session },
      )
      giveaway.winnersPublished = true
      giveaway.winnersFinalizedAt = new Date()
      await giveaway.save({ session })
      await AuditLog.create([{
        actorType: 'ADMIN',
        actorId: req.auth.userId,
        action: 'GIVEAWAY_WINNERS_PUBLISHED',
        targetType: 'GIVEAWAY',
        targetId: giveaway._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: {
          selectionMethod: req.body.selectionMethod.trim(),
          winnerCount: created.length,
        },
      }], { session })
      publishedWinners = created.map((winner) => ({
        id: winner._id,
        prizeId: winner.prizeId,
        publicDisplayId: winner.publicDisplayId,
        selectedAt: winner.selectedAt,
        status: winner.status,
      }))
    })
  } finally {
    await session.endSession()
  }

  return sendSuccess(res, { items: publishedWinners }, 201)
}))

export default router
