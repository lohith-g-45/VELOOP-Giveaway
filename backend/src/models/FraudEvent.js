import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  userId: { type: String, trim: true, maxlength: 200 },
  giveawayId: { type: mongoose.Schema.Types.ObjectId, ref: 'Giveaway' },
  participationId: { type: mongoose.Schema.Types.ObjectId, ref: 'GiveawayParticipation' },
  deviceHash: { type: String, maxlength: 128 },
  riskScore: { type: Number, min: 0, max: 100 },
  reasonCodes: [{ type: String, trim: true, maxlength: 100 }],
  action: { type: String, enum: ['ALLOW', 'FLAG', 'BLOCK', 'REVIEW'], required: true },
}, { timestamps: true })

schema.index({ giveawayId: 1, createdAt: -1 })
schema.index({ userId: 1, createdAt: -1 })

export const FraudEvent = mongoose.models.FraudEvent || mongoose.model('FraudEvent', schema)
