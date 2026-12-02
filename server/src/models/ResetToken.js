import mongoose from 'mongoose';

export const RESET_TTL_MS = 30 * 60 * 1000;

// A password-reset link. The token itself is only ever in the email; the database holds its
// SHA-256 hash, so a database leak cannot be used to reset anyone's password. Single use: the row
// is deleted the moment it is redeemed.
const resetSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const ResetToken = mongoose.model('ResetToken', resetSchema);
