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
import { csrfProtection } from '../middleware/csrfProtection.js'
const router = Router()
router.use(authenticate)
router.use(csrfProtection)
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

export function canTransitionGiveawayStatus(currentStatus, nextStatus) {
  return currentStatus === nextStatus || Boolean(allowedTransitions[currentStatus]?.has(nextStatus))
}

function isSafelyMaskedDisplayId(value) {
  return typeof value === 'string'
    && value.length <= 100
    && /^[A-Za-z0-9]{0,2}[*•]{2,}[A-Za-z0-9]{0,2}$/.test(value)
}

router.get('/', asyncHandler(async (req, res) => {
  requireDatabase()

  const page = req.query.page === undefined ? undefined : Number(req.query.page)
  const limit = req.query.limit === undefined ? undefined : Number(req.query.limit)
  const pageIsStrictInteger = req.query.page === undefined
    || (/^\d+$/.test(String(req.query.page)) && Number.isSafeInteger(page))
  const limitIsStrictInteger = req.query.limit === undefined
    || (/^\d+$/.test(String(req.query.limit)) && Number.isSafeInteger(limit))
  if (!pageIsStrictInteger || (req.query.page !== undefined && page < 1)
    || !limitIsStrictInteger || (req.query.limit !== undefined && (limit < 1 || limit > 100))) {
    throw new ApiError(400, 'INVALID_PAGINATION', 'Page must be a positive integer and limit must be between 1 and 100.')
  }

  const safePage = Number.isInteger(page) && page > 0 ? page : 1
  const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20
  const filter = {}

  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const search = req.query.search.trim().slice(0, 200)
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    filter.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { slug: { $regex: escaped, $options: 'i' } },
    ]
  }

  if (req.query.status !== undefined) {
    if (typeof req.query.status !== 'string' || !statuses.has(req.query.status)) {
      throw new ApiError(400, 'INVALID_STATUS', 'Giveaway status filter is invalid.')
    }
    if (req.query.status === 'DRAFT') filter.status = 'DRAFT'
    else if (req.query.status === 'ARCHIVED') filter.status = 'ARCHIVED'
    else if (req.query.status === 'UPCOMING') filter.status = { $nin: ['DRAFT', 'ARCHIVED'] }, filter.startAt = { $gt: new Date() }
    else if (req.query.status === 'ACTIVE') {
      const now = new Date()
      filter.status = { $nin: ['DRAFT', 'ARCHIVED'] }
      filter.startAt = { $lte: now }
      filter.endAt = { $gte: now }
    } else if (req.query.status === 'ENDED') {
      filter.status = { $nin: ['DRAFT', 'ARCHIVED'] }
      filter.endAt = { $lt: new Date() }
    }
  }

  const [giveaways, total] = await Promise.all([
    Giveaway.find(filter)
      .select('_id title slug description status startAt endAt prizes winnersPublished winnersFinalizedAt createdAt updatedAt')
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Giveaway.countDocuments(filter),
  ])

  const now = new Date()
  const items = giveaways.map((giveaway) => ({
    ...giveaway,
    status: deriveGiveawayStatus(giveaway, now),
  }))
  const [draft, upcoming, active, ended, archived] = await Promise.all([
    Giveaway.countDocuments({ status: 'DRAFT' }),
    Giveaway.countDocuments({ status: { $nin: ['DRAFT', 'ARCHIVED'] }, startAt: { $gt: now } }),
    Giveaway.countDocuments({ status: { $nin: ['DRAFT', 'ARCHIVED'] }, startAt: { $lte: now }, endAt: { $gte: now } }),
    Giveaway.countDocuments({ status: { $nin: ['DRAFT', 'ARCHIVED'] }, endAt: { $lt: now } }),
    Giveaway.countDocuments({ status: 'ARCHIVED' }),
  ])

  return sendSuccess(res, {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
    statistics: {
      total: await Giveaway.countDocuments({}),
      draft,
      upcoming,
      active,
      ended,
      archived,
    },
  })
}))

export function canPublishWinners(giveaway, now = Date.now()) {
  const effectiveStatus = deriveGiveawayStatus(giveaway, now)
  return (effectiveStatus === 'ENDED' || effectiveStatus === 'ARCHIVED')
    && giveaway.endAt.getTime() <= now
}

export function validateGiveawayPayload(body, isUpdate = false) {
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
  if (!isUpdate && body.status !== undefined && body.status !== 'DRAFT') {
    throw new ApiError(422, 'INVALID_STATUS_TRANSITION', 'New giveaways must be created in DRAFT status.')
  }
  if (!isUpdate) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200) {
      throw new ApiError(422, 'INVALID_GIVEAWAY', 'A valid giveaway title is required.')
    }
    if (typeof body.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug.trim().toLowerCase()) || body.slug.trim().length > 200) {
      throw new ApiError(422, 'INVALID_GIVEAWAY', 'Slug must contain lowercase letters, numbers, and hyphens.')
    }
    if (typeof body.description !== 'string' || !body.description.trim() || body.description.trim().length > 5000) {
      throw new ApiError(422, 'INVALID_GIVEAWAY', 'A valid description is required.')
    }
  } else {
    if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200)) {
      throw new ApiError(422, 'INVALID_GIVEAWAY', 'A valid giveaway title is required.')
    }
    if (body.slug !== undefined && (typeof body.slug !== 'string'
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug.trim().toLowerCase())
      || body.slug.trim().length > 200)) {
      throw new ApiError(422, 'INVALID_GIVEAWAY', 'Slug must contain lowercase letters, numbers, and hyphens.')
    }
    if (body.description !== undefined && (typeof body.description !== 'string'
      || !body.description.trim()
      || body.description.trim().length > 5000)) {
      throw new ApiError(422, 'INVALID_GIVEAWAY', 'A valid description is required.')
    }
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
    const prizeTypes = new Set(['PHYSICAL', 'GIFT_CARD', 'DIGITAL'])
    const entryCurrencies = new Set(['VEs', 'SVEs', 'Tokens'])
    for (const prize of body.prizes) {
      if (!prize || typeof prize !== 'object' || Array.isArray(prize)) {
        throw new ApiError(422, 'INVALID_PRIZE', 'Prize payload is invalid.')
      }
      if (typeof prize.name !== 'string' || !prize.name.trim() || prize.name.trim().length > 200) {
        throw new ApiError(422, 'INVALID_PRIZE', 'A valid prize name is required.')
      }
      if (!prizeTypes.has(prize.prizeType)) {
        throw new ApiError(422, 'INVALID_PRIZE', 'Prize type is invalid.')
      }
      if (!entryCurrencies.has(prize.entryCurrency)) {
        throw new ApiError(422, 'INVALID_PRIZE', 'Entry currency is invalid.')
      }
      if (typeof prize.entryAmount !== 'number' || !Number.isFinite(prize.entryAmount) || prize.entryAmount < 0) {
        throw new ApiError(422, 'INVALID_PRIZE', 'Entry amount must be a nonnegative number.')
      }
      if (!Number.isInteger(prize.winnerCount) || prize.winnerCount < 1 || prize.winnerCount > 1000) {
        throw new ApiError(422, 'INVALID_PRIZE', 'Winner count must be between 1 and 1000.')
      }
    }
  }
}

router.get('/:giveawayId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const giveaway = await Giveaway.findById(req.params.giveawayId)
    .select('_id title slug description status startAt endAt eligibility rules prizes winnersPublished winnersFinalizedAt createdAt updatedAt')
    .lean()
  if (!giveaway) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
  }
  return sendSuccess(res, {
    ...giveaway,
    status: deriveGiveawayStatus(giveaway),
  })
}))

router.post('/', asyncHandler(async (req, res) => {
  validateGiveawayPayload(req.body)
  requireDatabase()
  const fields = ['title', 'slug', 'description', 'status', 'startAt', 'endAt', 'eligibility', 'rules', 'prizes']
  const configuration = {}
  for (const field of fields) {
    if (req.body[field] !== undefined) configuration[field] = req.body[field]
  }
  configuration.slug = configuration.slug.trim().toLowerCase()
  configuration.title = configuration.title.trim()
  configuration.description = configuration.description.trim()
  configuration.status = 'DRAFT'
  const session = await mongoose.startSession()
  let giveaway
  try {
    await session.withTransaction(async () => {
      let createdGiveaway
      try {
        [createdGiveaway] = await Giveaway.create([configuration], { session })
      } catch (error) {
        if (error?.code === 11000) {
          throw new ApiError(409, 'DUPLICATE_SLUG', 'A giveaway with this slug already exists.')
        }
        throw error
      }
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
  if (update.slug !== undefined) update.slug = update.slug.trim().toLowerCase()
  if (update.title !== undefined) update.title = update.title.trim()
  if (update.description !== undefined) update.description = update.description.trim()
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
      if (update.status !== undefined &&
          !canTransitionGiveawayStatus(existing.status, update.status)) {
        throw new ApiError(409, 'INVALID_STATE_TRANSITION', 'The requested giveaway status transition is not allowed.')
      }
      const previousStatus = existing.status
      Object.assign(existing, update)
      await existing.validate()
      try {
        await existing.save({ session })
      } catch (error) {
        if (error?.code === 11000) {
          throw new ApiError(409, 'DUPLICATE_SLUG', 'A giveaway with this slug already exists.')
        }
        throw error
      }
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

router.get('/:giveawayId/winners', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const giveaway = await Giveaway.findById(req.params.giveawayId).select('_id title winnersPublished winnersFinalizedAt').lean()
  if (!giveaway) {
    throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
  }
  const winners = await GiveawayWinner.find({ giveawayId: giveaway._id })
    .select('_id prizeId userId publicDisplayId selectionMethod selectedAt claimDeadlineAt status selectionRunReference')
    .sort({ selectedAt: 1 })
    .lean()
  return sendSuccess(res, {
    items: winners,
    publicationStatus: giveaway.winnersPublished ? 'PUBLISHED' : 'UNPUBLISHED',
    publicationDate: giveaway.winnersFinalizedAt || null,
  })
}))

router.post('/:giveawayId/winners/draft', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  if (!Array.isArray(req.body?.winners) || req.body.winners.length === 0 || req.body.winners.length > 1000) {
    throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'At least one winner is required.')
  }
  if (typeof req.body.selectionMethod !== 'string' || !req.body.selectionMethod.trim()) {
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
  requireDatabase()
  const session = await mongoose.startSession()
  let createdWinners = []
  try {
    await session.withTransaction(async () => {
      const giveaway = await Giveaway.findById(req.params.giveawayId).session(session)
      if (!giveaway) throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
      if (!canPublishWinners(giveaway)) {
        throw new ApiError(409, 'WINNERS_NOT_ALLOWED', 'Winner records may only be created after the giveaway ends.')
      }
      if (giveaway.winnersPublished) {
        throw new ApiError(409, 'WINNERS_ALREADY_PUBLISHED', 'Do not replace winners after publication.')
      }
      const seen = new Set()
      const prizeCounts = new Map()
      createdWinners = []
      for (const payload of req.body.winners) {
        if (typeof payload?.userId !== 'string' || !payload.userId.trim()
          || !mongoose.isValidObjectId(payload.prizeId)
          || (payload.publicDisplayId !== undefined && !isSafelyMaskedDisplayId(payload.publicDisplayId))) {
          throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'Winner user and prize identifiers are required and public IDs must be masked.')
        }
        const key = `${payload.prizeId}:${payload.userId.trim()}`
        if (seen.has(key)) throw new ApiError(422, 'INVALID_WINNER_PAYLOAD', 'A winner cannot be listed more than once for the same prize.')
        seen.add(key)
        const prize = giveaway.prizes.find((item) => item._id.equals(payload.prizeId))
        if (!prize) throw new ApiError(422, 'INVALID_PRIZE', 'Winner prize is not associated with this giveaway.')
        const count = (prizeCounts.get(payload.prizeId) || 0) + 1
        prizeCounts.set(payload.prizeId, count)
        const existingCount = await GiveawayWinner.countDocuments({
          giveawayId: giveaway._id,
          prizeId: prize._id,
        }).session(session)
        if (existingCount + count > prize.winnerCount) {
          throw new ApiError(409, 'WINNER_LIMIT_EXCEEDED', 'The configured winner limit is exceeded.')
        }
        const participation = await GiveawayParticipation.findOne({
          giveawayId: giveaway._id,
          prizeId: prize._id,
          userId: payload.userId.trim(),
          status: 'CONFIRMED',
        }).session(session)
        if (!participation) throw new ApiError(422, 'INVALID_WINNER', 'Every winner must have confirmed participation.')
        const existing = await GiveawayWinner.findOne({
          giveawayId: giveaway._id,
          prizeId: prize._id,
          userId: payload.userId.trim(),
        }).session(session)
        if (existing) throw new ApiError(409, 'DUPLICATE_WINNER', 'A winner record already exists for this prize.')
      }
      const created = await GiveawayWinner.create(req.body.winners.map((payload) => ({
        giveawayId: giveaway._id,
        prizeId: payload.prizeId,
        userId: payload.userId.trim(),
        publicDisplayId: payload.publicDisplayId?.trim(),
        selectionMethod: req.body.selectionMethod.trim(),
        claimDeadlineAt: req.body.claimDeadlineAt ? new Date(req.body.claimDeadlineAt) : undefined,
        status: 'SELECTED',
        selectionRunReference: req.body.selectionRunReference?.trim(),
      })), { session })
      await AuditLog.create([{
        actorType: 'ADMIN',
        actorId: req.auth.userId,
        action: 'GIVEAWAY_WINNERS_CREATED',
        targetType: 'GIVEAWAY',
        targetId: giveaway._id.toString(),
        result: 'SUCCESS',
        requestId: res.locals.requestId,
        details: { winnerCount: created.length, publicationStatus: 'SELECTED' },
      }], { session })
      createdWinners = created.map((winner) => ({
        id: winner._id,
        prizeId: winner.prizeId,
        publicDisplayId: winner.publicDisplayId,
        status: winner.status,
        selectedAt: winner.selectedAt,
      }))
    })
  } finally {
    await session.endSession()
  }
  return sendSuccess(res, { items: createdWinners }, 201)
}))

router.patch('/:giveawayId/winners/publish', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.giveawayId)) {
    throw new ApiError(400, 'INVALID_GIVEAWAY_ID', 'Giveaway ID is invalid.')
  }
  requireDatabase()
  const session = await mongoose.startSession()
  let publishedWinners = []
  try {
    await session.withTransaction(async () => {
      const giveaway = await Giveaway.findById(req.params.giveawayId).session(session)
      if (!giveaway) throw new ApiError(404, 'GIVEAWAY_NOT_FOUND', 'Giveaway was not found.')
      if (!canPublishWinners(giveaway)) {
        throw new ApiError(409, 'WINNERS_NOT_ALLOWED', 'Winners may only be published after the giveaway ends.')
      }
      if (giveaway.winnersPublished) {
        throw new ApiError(409, 'WINNERS_ALREADY_PUBLISHED', 'Winners are already published; no replacement occurred.')
      }
      const selected = await GiveawayWinner.find({ giveawayId: giveaway._id, status: 'SELECTED' }).session(session)
      if (selected.length === 0) throw new ApiError(409, 'WINNERS_NOT_READY', 'Create winner records before publication.')
      await GiveawayWinner.updateMany(
        { _id: { $in: selected.map((winner) => winner._id) }, status: 'SELECTED' },
        { $set: { status: 'PUBLISHED' } },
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
        details: { winnerCount: selected.length },
      }], { session })
      publishedWinners = selected.map((winner) => ({
        id: winner._id,
        prizeId: winner.prizeId,
        publicDisplayId: winner.publicDisplayId,
        selectedAt: winner.selectedAt,
        status: 'PUBLISHED',
      }))
    })
  } finally {
    await session.endSession()
  }
  return sendSuccess(res, { items: publishedWinners })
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
        const existing = await GiveawayWinner.find({
          giveawayId: giveaway._id,
          status: 'PUBLISHED',
        }).session(session)
        const requested = new Set(winners.map((winner) => `${winner.prizeId}:${winner.userId}`))
        const actual = new Set(existing.map((winner) => `${winner.prizeId}:${winner.userId}`))
        const identical = requested.size === actual.size
          && [...requested].every((key) => actual.has(key))
        if (!identical) {
          throw new ApiError(409, 'WINNERS_ALREADY_PUBLISHED', 'Winners are already published; no replacement occurred.')
        }
        publishedWinners = existing.map((winner) => ({
          id: winner._id,
          prizeId: winner.prizeId,
          publicDisplayId: winner.publicDisplayId,
          selectedAt: winner.selectedAt,
          status: winner.status,
        }))
        return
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
