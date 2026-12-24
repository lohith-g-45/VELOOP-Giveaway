import mongoose from 'mongoose'
import { PrizeSchema } from './Prize.js'

const giveawaySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 200 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  status: {
    type: String,
    enum: ['DRAFT', 'UPCOMING', 'ACTIVE', 'ENDED', 'ARCHIVED'],
    default: 'DRAFT',
    required: true,
  },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  eligibility: { type: String, trim: true, maxlength: 2000 },
  rules: [{ type: String, trim: true, maxlength: 2000 }],
  prizes: {
    type: [PrizeSchema],
    validate: [(value) => value.length > 0, 'At least one prize is required.'],
  },
  winnersPublished: { type: Boolean, default: false },
  winnersFinalizedAt: { type: Date },
}, { timestamps: true })

giveawaySchema.pre('validate', function validateSchedule() {
  if (this.startAt && this.endAt && this.endAt <= this.startAt) {
    this.invalidate('endAt', 'End date must be after the start date.')
  }
})

giveawaySchema.index({ status: 1, startAt: 1, endAt: 1 })
giveawaySchema.index({ winnersPublished: 1, endAt: -1 })

export const Giveaway = mongoose.models.Giveaway || mongoose.model('Giveaway', giveawaySchema)
