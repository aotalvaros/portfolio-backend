import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  idUsuario: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true,
  },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['superAdmin', 'user'], default: 'user' },
  name: { type: String, required: true, trim: true },
  avatar: { type: String, default: '' },
  phone: { type: String, default: '' },
  permissions: { type: [String], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  mustChangePassword: { type: Boolean, default: true },
  passwordChangedAt: { type: Date, default: null },
  isBlocked: { type: Boolean, default: false },
  blockedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  blockedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  isVerified: { type: Boolean, default: false },
  // Una entrada por dispositivo; solo se guarda el hash del refresh token.
  sessions: {
    type: [
      {
        _id: false,
        tokenHash: { type: String, required: true },
        expiresAt: { type: Date, required: true },
        previousHash: { type: String, default: null },
        rotatedAt: { type: Date, default: null },
      },
    ],
    default: [],
    select: false,
  },
}, { timestamps: true });

userSchema.index({ 'sessions.tokenHash': 1 });
userSchema.index({ 'sessions.previousHash': 1 });

export const User = mongoose.model('User', userSchema);