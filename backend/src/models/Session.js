import mongoose from 'mongoose'

const sessionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true,
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expireAfterSeconds: 0 },
  },
  revokedAt: {
    type: Date,
    default: null,
  },
  userAgent: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  ipHash: {
    type: String,
    maxlength: 128,
  },
}, { timestamps: true })

sessionSchema.index({ userId: 1, revokedAt: 1, expiresAt: 1 })

export const Session = mongoose.models.Session || mongoose.model('Session', sessionSchema)
