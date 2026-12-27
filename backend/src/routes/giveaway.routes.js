import { Router } from 'express'
import mongoose from 'mongoose'
import { Giveaway } from '../models/Giveaway.js'
import { GiveawayParticipation } from '../models/GiveawayParticipation.js'
import { GiveawayWinner } from '../models/GiveawayWinner.js'
import { ApiError } from '../utils/apiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendSuccess } from '../utils/apiResponse.js'

const router = Router()
export function attachParticipationCounts(giveaways, groupedCounts) {
  const countsByGiveawayId = new Map(
    groupedCounts.map(({ _id, count }) => [_id.toString(), count]),
  )

  return giveaways.map((giveaway) => ({
    ...giveaway,
    participantCount: countsByGiveawayId.get(giveaway._id.toString()) || 0,
  }))
}

function requireDatabase() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database-dependent functionality is unavailable.')
  }
}

router.get('/', asyncHandler(async (req, res) => {
  const statuses = new Set(['UPCOMING', 'ACTIVE', 'ENDED', 'ARCHIVED'])
  const filter = { status: { $ne: 'DRAFT' } }
  if (req.query.status) {
    if (!statuses.has(req.query.status)) {
      throw new ApiError(400, 'INVALID_STATUS', 'Giveaway status is invalid.')
    }
    filter.status = req.query.status
  }
  requireDatabase()

  const giveaways = await Giveaway.find(filter)
    .select('-__v')
    .sort({ startAt: 1 })
    .lean()
  const groupedCounts = giveaways.length
    ? await GiveawayParticipation.aggregate([
      {
        $match: {
          giveawayId: { $in: giveaways.map((giveaway) => giveaway._id) },
          status: 'CONFIRMED',
        },
      },
      { $group: { _id: '$giveawayId', count: { $sum: 1 } } },
    ])
    : []

  const now = new Date()
  const items = attachParticipationCounts(giveaways, groupedCounts).map((giveaway) => ({
    ...giveaway,
    status: deriveGiveawayStatus(giveaway, now),
  }))
  return sendSuccess(res, { items })
}))

router.get('/slug/:slug', asyncHandler(async (req, res) => {
  requireDatabase()
  const giveaway = await Giveaway.findOne({
    slug: req.params.slug,
    status: { $ne: 'DRAFT' },
  }).select('-__v').lean()

  if (!giveaway) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found or is not published.')
  }
  const participantCount = await GiveawayParticipation.countDocuments({
    giveawayId: giveaway._id,
    status: 'CONFIRMED',
  })
  return sendSuccess(res, {
    ...giveaway,
    status: deriveGiveawayStatus(giveaway),
    participantCount,
  })
}))

router.get('/:giveawayId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const giveaway = await Giveaway.findOne({
    _id: req.params.giveawayId,
    status: { $ne: 'DRAFT' },
  }).select('-__v').lean()
  if (!giveaway) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found or is not published.')
  }
  const participantCount = await GiveawayParticipation.countDocuments({
    giveawayId: giveaway._id,
    status: 'CONFIRMED',
  })
  return sendSuccess(res, {
    ...giveaway,
    status: deriveGiveawayStatus(giveaway),
    participantCount,
  })
}))

router.get('/slug/:slug/winners', asyncHandler(async (req, res) => {
  requireDatabase()
  const giveaway = await Giveaway.findOne({
    slug: req.params.slug,
    status: { $ne: 'DRAFT' },
  }).select('_id title prizes winnersPublished winnersFinalizedAt').lean()
  if (!giveaway) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found or is not published.')
  }
  if (!giveaway.winnersPublished) {
    return sendSuccess(res, {
      items: [],
      publicationStatus: 'UNPUBLISHED',
      publicationDate: null,
      giveawayTitle: giveaway.title,
    })
  }
  const winners = await GiveawayWinner.find({
    giveawayId: giveaway._id,
    status: 'PUBLISHED',
  }).select('prizeId publicDisplayId selectedAt status -_id').lean()
  const prizeNames = new Map((giveaway.prizes || []).map((prize) => [prize._id.toString(), prize.name]))
  return sendSuccess(res, {
    items: winners.map((winner) => ({
      prizeId: winner.prizeId,
      prizeName: prizeNames.get(winner.prizeId.toString()) || 'Prize details unavailable',
      displayName: winner.publicDisplayId || 'Winner announced',
      selectedAt: winner.selectedAt,
      publicationStatus: 'PUBLISHED',
    })),
    publicationStatus: 'PUBLISHED',
    publicationDate: giveaway.winnersFinalizedAt || null,
    giveawayTitle: giveaway.title,
  })
}))

router.get('/:giveawayId/winners', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const giveaway = await Giveaway.findOne({
    _id: req.params.giveawayId,
    status: { $ne: 'DRAFT' },
  }).select('_id title prizes winnersPublished winnersFinalizedAt').lean()
  if (!giveaway) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found or is not published.')
  }
  if (!giveaway.winnersPublished) {
    return sendSuccess(res, {
      items: [],
      publicationStatus: 'UNPUBLISHED',
      publicationDate: null,
      giveawayTitle: giveaway.title,
    })
  }
  const winners = await GiveawayWinner.find({
    giveawayId: giveaway._id,
    status: 'PUBLISHED',
  }).select('prizeId publicDisplayId selectedAt status -_id').lean()
  const prizeNames = new Map((giveaway.prizes || []).map((prize) => [prize._id.toString(), prize.name]))
  return sendSuccess(res, {
    items: winners.map((winner) => ({
      prizeId: winner.prizeId,
      prizeName: prizeNames.get(winner.prizeId.toString()) || 'Prize details unavailable',
      displayName: winner.publicDisplayId || 'Winner announced',
      selectedAt: winner.selectedAt,
      publicationStatus: 'PUBLISHED',
    })),
    publicationStatus: 'PUBLISHED',
    publicationDate: giveaway.winnersFinalizedAt || null,
    giveawayTitle: giveaway.title,
  })
}))

export default router
import { deriveGiveawayStatus } from '../utils/lifecycle.js'
