import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  giveawayId: { type: mongoose.Schema.Types.ObjectId, ref: 'Giveaway', required: true, index: true },
  prizeId: { type: mongoose.Schema.Types.ObjectId },
  userId: { type: String, required: true, trim: true, maxlength: 200 },
  entryCurrency: { type: String, enum: ['VEs', 'SVEs', 'Tokens'], required: true },
  entryAmount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['PENDING', 'CONFIRMED', 'FAILED', 'REVERSED'], default: 'PENDING', required: true },
  joinedAt: { type: Date, default: Date.now },
  transactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'GiveawayEntryTransaction' },
  deviceHash: { type: String, maxlength: 128 },
}, { timestamps: true })

schema.index({ userId: 1, giveawayId: 1 }, { unique: true })
schema.index(
  { transactionId: 1 },
  { unique: true, partialFilterExpression: { transactionId: { $type: 'objectId' } } },
)
schema.index({ giveawayId: 1, status: 1 })
schema.index({ userId: 1, joinedAt: -1 })

export const GiveawayParticipation = mongoose.models.GiveawayParticipation || mongoose.model('GiveawayParticipation', schema)
