import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { OtpChallenge, OTP_MAX_ATTEMPTS, OTP_TTL_MS } from '../models/OtpChallenge.js';
import { AppError } from '../utils/AppError.js';
import { COOKIE_NAME, cookieOptions, signToken } from '../middleware/auth.js';
import { canSendRealMail, otpMail, queueMail } from '../services/mailer.js';

// Creates a fresh 6-digit challenge for the user (replacing any older one) and mails the code.
// Only the bcrypt hash is stored. Returns the challenge id the client must send back with the code.
export async function startChallenge(user) {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await OtpChallenge.deleteMany({ user: user._id });
  const challenge = await OtpChallenge.create({ user: user._id, codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(Date.now() + OTP_TTL_MS) });
  await queueMail(otpMail(user.email, code), { sensitive: true });
  return challenge._id;
}

// Second step of sign-in. No session cookie exists before this succeeds.
export async function verify(req, res) {
  const { challengeId, code } = req.body;
  // Count the try first, atomically, so parallel guesses cannot exceed the limit.
  const challenge = await OtpChallenge.findOneAndUpdate(
    { _id: challengeId, expiresAt: { $gt: new Date() }, attempts: { $lt: OTP_MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  );
  if (!challenge) {
    const locked = await OtpChallenge.exists({ _id: challengeId, expiresAt: { $gt: new Date() }, attempts: { $gte: OTP_MAX_ATTEMPTS } });
    if (locked) throw new AppError(429, 'Too many wrong codes. Log in again to get a new one.');
    throw new AppError(401, 'That code has expired. Log in again to get a new one.');
  }
  if (!(await bcrypt.compare(code, challenge.codeHash))) {
    const left = OTP_MAX_ATTEMPTS - challenge.attempts;
    throw new AppError(401, left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code is not right. Log in again to get a new one.');
  }
  // Single use: whoever deletes the row wins, so one code cannot open two sessions.
  const used = await OtpChallenge.deleteOne({ _id: challenge._id });
  if (used.deletedCount !== 1) throw new AppError(401, 'That code has already been used.');
  const user = await User.findById(challenge.user);
  if (!user) throw new AppError(401, 'Account no longer exists');
  user.lastActiveAt = new Date();
  await user.save();
  res.cookie(COOKIE_NAME, signToken(user._id), cookieOptions());
  res.json({ user });
}

async function confirmPassword(req) {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!user || !(await user.checkPassword(req.body.password))) throw new AppError(401, 'Password is incorrect');
  return user;
}

export async function enable(req, res) {
  if (!canSendRealMail()) throw new AppError(503, 'Email is not set up on this server, so two-step sign-in cannot be turned on.');
  const user = await confirmPassword(req);
  user.twoFactorEnabled = true;
  await user.save();
  res.json({ user });
}

export async function disable(req, res) {
  const user = await confirmPassword(req);
  user.twoFactorEnabled = false;
  await user.save();
  await OtpChallenge.deleteMany({ user: user._id });
  res.json({ user });
}
