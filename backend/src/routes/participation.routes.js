import { Router } from 'express'
import mongoose from 'mongoose'
import { Giveaway } from '../models/Giveaway.js'
import { GiveawayParticipation } from '../models/GiveawayParticipation.js'
import { GiveawayEntryTransaction } from '../models/GiveawayEntryTransaction.js'
import { AuditLog } from '../models/AuditLog.js'
import { authenticate } from '../middleware/authenticate.js'
import { ApiError } from '../utils/apiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'
import {
  assertWalletAvailable,
  debitEntryFee,
} from '../integrations/wallet/velooppWallet.adapter.js'
import { deriveGiveawayStatus } from '../utils/lifecycle.js'

const router = Router()

function requireDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
  }
}

async function updateParticipationState({
  transactionId,
  participationId,
  status,
  providerReference,
  requestId,
}) {
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      const transaction = await GiveawayEntryTransaction.findById(transactionId).session(session)
      const participation = await GiveawayParticipation.findById(participationId).session(session)
      if (!transaction || !participation) {
        throw new ApiError(500, 'PARTICIPATION_RECORD_UNAVAILABLE', 'The participation could not be finalized.')
      }
      transaction.status = status
      if (providerReference) transaction.providerReference = providerReference
      participation.status = status === 'SUCCESS' ? 'CONFIRMED' : status
      await transaction.save({ session })
      await participation.save({ session })
      await AuditLog.create([{
        actorType: 'USER',
        actorId: transaction.userId,
        action: 'GIVEAWAY_PARTICIPATION_FINALIZED',
        targetType: 'GIVEAWAY_PARTICIPATION',
        targetId: participation._id.toString(),
        result: status === 'FAILED' ? 'FAILURE' : 'SUCCESS',
        requestId,
        details: {
          giveawayId: transaction.giveawayId.toString(),
          transactionId: transaction._id.toString(),
          entryCurrency: transaction.currency,
          entryAmount: transaction.amount,
          status,
        },
      }], { session })
    })
  } finally {
    await session.endSession()
  }
}

export function resolveParticipationReplay(transaction, participation, requestedPrizeId) {
  if (!transaction) return null
  if (!participation) {
    throw new ApiError(500, 'PARTICIPATION_RECORD_UNAVAILABLE', 'The participation could not be finalized.')
  }
  if (String(participation.prizeId) !== String(requestedPrizeId)) {
    throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'The idempotency key was already used for a different prize.')
  }

  if (transaction.status === 'PENDING') {
    throw new ApiError(503, 'WALLET_CONFIRMATION_PENDING', 'The wallet has not confirmed the entry fee.')
  }
  if (transaction.status === 'FAILED') {
    throw new ApiError(402, 'WALLET_DEBIT_FAILED', 'The wallet could not confirm the entry fee.')
  }
  if (transaction.status === 'REVERSED') {
    throw new ApiError(409, 'PARTICIPATION_REVERSED', 'The participation entry was reversed.')
  }
  if (transaction.status !== 'SUCCESS' || participation.status !== 'CONFIRMED') {
    throw new ApiError(500, 'PARTICIPATION_RECORD_UNAVAILABLE', 'The participation could not be finalized.')
  }

  return {
    participationId: participation._id,
    giveawayId: transaction.giveawayId,
    status: participation.status,
    fee: {
      currency: transaction.currency,
      amount: transaction.amount,
    },
  }
}

async function findParticipationReplay({ idempotencyKey, userId, giveawayId, prizeId }) {
  if (!idempotencyKey) return null
  const transaction = await GiveawayEntryTransaction.findOne({
    idempotencyKey,
    userId,
    giveawayId,
  })
  if (!transaction) return null
  const participation = transaction.participationId
    ? await GiveawayParticipation.findById(transaction.participationId)
    : null
  return resolveParticipationReplay(transaction, participation, prizeId)
}

router.post('/:giveawayId/participate', authenticate, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()

  const giveaway = await Giveaway.findById(req.params.giveawayId)
  if (!giveaway || giveaway.status === 'DRAFT') {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
  }
  const effectiveStatus = deriveGiveawayStatus(giveaway)
  if (effectiveStatus !== 'ACTIVE') {
    throw new ApiError(409, 'GIVEAWAY_NOT_ACTIVE', 'The giveaway is not active.')
  }

  const now = Date.now()
  if (now < giveaway.startAt.getTime()) {
    throw new ApiError(409, 'GIVEAWAY_NOT_ACTIVE', 'The giveaway has not started.')
  }
  if (now > giveaway.endAt.getTime()) {
    throw new ApiError(409, 'GIVEAWAY_ENDED', 'The giveaway has ended.')
  }

  const prizeId = req.body?.prizeId
  let prize
  if (prizeId) {
    if (!mongoose.isValidObjectId(prizeId)) {
      throw new ApiError(422, 'INVALID_PRIZE', 'Prize ID is invalid.')
    }
    prize = giveaway.prizes.find((item) => item._id.equals(prizeId))
  } else {
    prize = giveaway.prizes[0]
  }
  if (!prize) {
    throw new ApiError(422, 'INVALID_PRIZE', 'The giveaway has no valid prize.')
  }

  const rawIdempotencyKey = req.get('Idempotency-Key')
  if (rawIdempotencyKey && (rawIdempotencyKey.length > 200 || !rawIdempotencyKey.trim())) {
    throw new ApiError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency key is invalid.')
  }
  const idempotencyKey = rawIdempotencyKey?.trim()

  const replay = await findParticipationReplay({
    idempotencyKey,
    userId: req.auth.userId,
    giveawayId: giveaway._id,
    prizeId: prize._id,
  })
  if (replay) {
    return sendSuccess(res, replay)
  }

  const existing = await GiveawayParticipation.findOne({
    userId: req.auth.userId,
    giveawayId: giveaway._id,
  })
  if (existing) {
    throw new ApiError(409, 'ALREADY_PARTICIPATING', 'You already participate in this giveaway.')
  }

  assertWalletAvailable()

  let participation
  let transaction
  let creationError
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      const [createdTransaction] = await GiveawayEntryTransaction.create([{
        userId: req.auth.userId,
        giveawayId: giveaway._id,
        currency: prize.entryCurrency,
        amount: prize.entryAmount,
        status: 'PENDING',
        idempotencyKey,
      }], { session })
      transaction = createdTransaction
      const [createdParticipation] = await GiveawayParticipation.create([{
        userId: req.auth.userId,
        giveawayId: giveaway._id,
        prizeId: prize._id,
        entryCurrency: prize.entryCurrency,
        entryAmount: prize.entryAmount,
        status: 'PENDING',
        transactionId: transaction._id,
      }], { session })
      participation = createdParticipation
      transaction.participationId = participation._id
      await transaction.save({ session })
      await AuditLog.create([{
        actorType: 'USER',
        actorId: req.auth.userId,
        action: 'GIVEAWAY_PARTICIPATION_PENDING',
        targetType: 'GIVEAWAY_PARTICIPATION',
        targetId: participation._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: {
          giveawayId: giveaway._id.toString(),
          transactionId: transaction._id.toString(),
          entryCurrency: prize.entryCurrency,
          entryAmount: prize.entryAmount,
          status: 'PENDING',
        },
      }], { session })
    })
  } catch (error) {
    creationError = error
  } finally {
    await session.endSession()
  }

  if (creationError) {
    if (creationError?.code === 11000) {
      const replayAfterConflict = await findParticipationReplay({
        idempotencyKey,
        userId: req.auth.userId,
        giveawayId: giveaway._id,
        prizeId: prize._id,
      })
      if (replayAfterConflict) {
        return sendSuccess(res, replayAfterConflict)
      }
      throw new ApiError(409, 'ALREADY_PARTICIPATING', 'You already participate in this giveaway.')
    }
    throw creationError
  }

  const idempotencyReference = idempotencyKey || `${req.auth.userId}:${giveaway._id}:${prize._id}`
  let debit
  try {
    debit = await debitEntryFee({
      userId: req.auth.userId,
      giveawayId: giveaway._id.toString(),
      currency: prize.entryCurrency,
      amount: prize.entryAmount,
      idempotencyKey: idempotencyReference,
    })
  } catch (error) {
    if (error?.code === 'WALLET_DEBIT_FAILED') {
      await updateParticipationState({
        transactionId: transaction._id,
        participationId: participation._id,
        status: 'FAILED',
        requestId: res.locals.requestId,
      })
    }
    throw error
  }
  if (debit?.confirmed !== true) {
    throw new ApiError(503, 'WALLET_CONFIRMATION_PENDING', 'The wallet has not confirmed the entry fee.')
  }
  await updateParticipationState({
    transactionId: transaction._id,
    participationId: participation._id,
    status: 'SUCCESS',
    providerReference: debit.providerReference,
    requestId: res.locals.requestId,
  })
  participation.status = 'CONFIRMED'

  return sendSuccess(res, {
    participationId: participation._id,
    giveawayId: giveaway._id,
    status: participation.status,
    fee: {
      currency: prize.entryCurrency,
      amount: prize.entryAmount,
    },
  }, 201)
}))

router.get('/:giveawayId/my-status', authenticate, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()

  const giveaway = await Giveaway.findOne({
    _id: req.params.giveawayId,
    status: { $ne: 'DRAFT' },
  }).select('_id').lean()
  if (!giveaway) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found or is not published.')
  }

  const participation = await GiveawayParticipation.findOne({
    userId: req.auth.userId,
    giveawayId: giveaway._id,
  }).select('_id status entryCurrency entryAmount joinedAt').lean()

  return sendSuccess(res, participation ? {
    participating: participation.status === 'CONFIRMED',
    participationId: participation._id,
    status: participation.status,
    fee: { currency: participation.entryCurrency, amount: participation.entryAmount },
    joinedAt: participation.joinedAt,
  } : { participating: false, status: 'NOT_PARTICIPATING' })
}))

router.get('/participations/me', authenticate, asyncHandler(async (req, res) => {
  requireDatabase()
  const items = await GiveawayParticipation.find({ userId: req.auth.userId })
    .populate('giveawayId', 'title slug status startAt endAt')
    .sort({ joinedAt: -1 })
    .lean()
  return sendSuccess(res, { items })
}))

export default router
