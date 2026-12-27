import mongoose from 'mongoose'

const normalizedEmail = (value) => typeof value === 'string'
  ? value.trim().toLowerCase()
  : value

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 100,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    set: normalizedEmail,
    maxlength: 254,
  },
  passwordHash: {
    type: String,
    required: true,
    select: false,
  },
  roles: {
    type: [{ type: String, enum: ['USER', 'ADMIN'] }],
    required: true,
    default: ['USER'],
  },
  accountStatus: {
    type: String,
    enum: ['ACTIVE', 'SUSPENDED', 'DISABLED'],
    default: 'ACTIVE',
    required: true,
  },
  emailVerified: {
    type: Boolean,
    default: false,
    required: true,
  },
}, { timestamps: true })

userSchema.index({ accountStatus: 1, createdAt: -1 })

export function safeUserResponse(user) {
  return {
    id: user._id?.toString() || user.id,
    name: user.name,
    email: user.email,
    roles: Array.from(new Set(['USER', ...(user.roles || [])])),
    accountStatus: user.accountStatus,
    emailVerified: user.emailVerified,
  }
}

export const User = mongoose.models.User || mongoose.model('User', userSchema)
