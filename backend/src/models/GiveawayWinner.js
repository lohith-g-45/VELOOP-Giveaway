import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  giveawayId: { type: mongoose.Schema.Types.ObjectId, ref: 'Giveaway', required: true },
  prizeId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: String, required: true, trim: true, maxlength: 200 },
  publicDisplayId: { type: String, trim: true, maxlength: 100 },
  selectionMethod: { type: String, required: true, trim: true, maxlength: 200 },
  selectedAt: { type: Date, default: Date.now, required: true },
  claimDeadlineAt: { type: Date },
  status: { type: String, enum: ['SELECTED', 'PUBLISHED', 'WITHHELD', 'REVOKED'], default: 'SELECTED', required: true },
  selectionRunReference: { type: String, trim: true, maxlength: 200 },
}, { timestamps: true })

schema.index({ giveawayId: 1, prizeId: 1, userId: 1 }, { unique: true })
schema.index({ giveawayId: 1, prizeId: 1, status: 1 })

export const GiveawayWinner = mongoose.models.GiveawayWinner || mongoose.model('GiveawayWinner', schema)
