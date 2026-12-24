import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  actorType: { type: String, enum: ['SYSTEM', 'USER', 'ADMIN'], required: true },
  actorId: { type: String, required: true, trim: true, maxlength: 200 },
  action: { type: String, required: true, trim: true, maxlength: 200 },
  targetType: { type: String, required: true, trim: true, maxlength: 100 },
  targetId: { type: String, required: true, trim: true, maxlength: 200 },
  result: { type: String, enum: ['SUCCESS', 'FAILURE'], required: true },
  requestId: { type: String, required: true, trim: true, maxlength: 200 },
  details: { type: mongoose.Schema.Types.Mixed },
}, { timestamps: true })

schema.index({ targetType: 1, targetId: 1, createdAt: -1 })
schema.index({ actorId: 1, createdAt: -1 })
schema.index({ requestId: 1 })

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', schema)
