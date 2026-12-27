import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  _id: {
    type: String,
    enum: ['first-admin'],
    required: true,
  },
  createdAt: {
    type: Date,
    required: true,
  },
}, {
  collection: 'adminBootstrapGuards',
  versionKey: false,
})

export const AdminBootstrapGuard = mongoose.models.AdminBootstrapGuard
  || mongoose.model('AdminBootstrapGuard', schema)
