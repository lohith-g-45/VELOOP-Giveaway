import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  winnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'GiveawayWinner', required: true, unique: true },
  giveawayId: { type: mongoose.Schema.Types.ObjectId, ref: 'Giveaway', required: true },
  userId: { type: String, required: true, trim: true, maxlength: 200 },
  status: {
    type: String,
    enum: ['NOT_SUBMITTED', 'PENDING', 'SUBMITTED', 'PROCESSING', 'APPROVED', 'REJECTED', 'COMPLETED', 'FULFILLED', 'EXPIRED'],
    default: 'NOT_SUBMITTED',
    required: true,
  },
  deadlineAt: { type: Date },
  submittedAt: { type: Date },
  privateClaimData: { type: mongoose.Schema.Types.Mixed, select: false },
  statusHistory: [{
    status: {
      type: String,
      enum: ['NOT_SUBMITTED', 'PENDING', 'SUBMITTED', 'PROCESSING', 'APPROVED', 'REJECTED', 'COMPLETED', 'FULFILLED', 'EXPIRED'],
      required: true,
    },
    changedAt: { type: Date, default: Date.now, required: true },
  }],
}, { timestamps: true })

schema.index({ status: 1, submittedAt: -1 })
schema.index({ userId: 1, giveawayId: 1 })

export const PrizeClaim = mongoose.models.PrizeClaim || mongoose.model('PrizeClaim', schema)
