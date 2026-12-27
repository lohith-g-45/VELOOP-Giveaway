import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  userId: { type: String, required: true, trim: true, maxlength: 200 },
  giveawayId: { type: mongoose.Schema.Types.ObjectId, ref: 'Giveaway', required: true },
  participationId: { type: mongoose.Schema.Types.ObjectId, ref: 'GiveawayParticipation' },
  providerReference: { type: String, trim: true, maxlength: 200, unique: true, sparse: true },
  idempotencyKey: { type: String, trim: true, maxlength: 200 },
  currency: { type: String, enum: ['VEs', 'SVEs', 'Tokens'], required: true },
  amount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['PENDING', 'SUCCESS', 'FAILED', 'REVERSED'], default: 'PENDING', required: true },
}, { timestamps: true })

schema.index({ userId: 1, createdAt: -1 })
schema.index({ giveawayId: 1, createdAt: -1 })
schema.index(
  { participationId: 1 },
  { unique: true, partialFilterExpression: { participationId: { $type: 'objectId' } } },
)
schema.index(
  { userId: 1, giveawayId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
)

export const GiveawayEntryTransaction = mongoose.models.GiveawayEntryTransaction || mongoose.model('GiveawayEntryTransaction', schema)
