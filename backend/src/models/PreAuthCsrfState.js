import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  stateHash: {
    type: String,
    required: true,
    unique: true,
  },
  expiresAt: {
    type: Date,
    required: true,
    index: { expireAfterSeconds: 0 },
  },
}, {
  collection: 'preAuthCsrfStates',
  versionKey: false,
})

export const PreAuthCsrfState = mongoose.models.PreAuthCsrfState
  || mongoose.model('PreAuthCsrfState', schema)
