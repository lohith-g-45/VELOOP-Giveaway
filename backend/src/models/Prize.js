import mongoose from 'mongoose'

export const PrizeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, trim: true, maxlength: 2000 },
  prizeType: {
    type: String,
    enum: ['PHYSICAL', 'GIFT_CARD', 'DIGITAL'],
    required: true,
  },
  entryCurrency: {
    type: String,
    enum: ['VEs', 'SVEs', 'Tokens'],
    required: true,
  },
  entryAmount: { type: Number, required: true, min: 0 },
  winnerCount: { type: Number, required: true, min: 1, max: 1000 },
  position: { type: Number, min: 1 },
  publicReference: { type: String, trim: true, maxlength: 500 },
}, { _id: true, timestamps: true })
