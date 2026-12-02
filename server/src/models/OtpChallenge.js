import mongoose from 'mongoose';

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

// One pending email sign-in code. Only the bcrypt hash of the 6 digits is stored. The TTL index
// removes expired rows (it runs about once a minute, so the verify step also checks expiresAt).
const otpSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const OtpChallenge = mongoose.model('OtpChallenge', otpSchema);
