import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { ResetToken, RESET_TTL_MS } from '../models/ResetToken.js';
import { OtpChallenge } from '../models/OtpChallenge.js';
import { AppError } from '../utils/AppError.js';
import { COOKIE_NAME, cookieOptions, signToken } from '../middleware/auth.js';
import { queueMail, resetMail } from '../services/mailer.js';
import { startChallenge } from './twoFactorController.js';

const HUES = [140, 25, 210, 330, 60, 270, 180, 0];

export async function register(req, res) {
  const { name, email, password } = req.body;
  const exists = await User.exists({ email });
  if (exists) throw new AppError(409, 'An account with this email already exists');
  const count = await User.estimatedDocumentCount();
  const user = await User.create({ name, email, passwordHash: await User.hashPassword(password), hue: HUES[count % HUES.length] });
  res.cookie(COOKIE_NAME, signToken(user._id), cookieOptions());
  queueMail({
    to: email,
    subject: 'Welcome to TaskFlow',
    text: `Hi ${name}, your account is ready. Create a board or join one with an invite code.`,
  }).catch(() => {});
  res.status(201).json({ user });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  // Same message for unknown email and wrong password, so emails cannot be probed.
  if (!user || !(await user.checkPassword(password))) throw new AppError(401, 'Email or password is incorrect');
  // Two-step sign-in: the password was right, but no cookie is issued until the emailed code is verified.
  if (user.twoFactorEnabled) return res.json({ needs2fa: true, challengeId: await startChallenge(user) });
  user.lastActiveAt = new Date();
  await user.save();
  res.cookie(COOKIE_NAME, signToken(user._id), cookieOptions());
  res.json({ user });
}

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

// Always answers 204, whether or not the email has an account (no probing). The work happens after
// the reply so response time does not reveal it either.
export async function forgot(req, res) {
  res.status(204).end();
  try {
    const user = await User.findOne({ email: req.body.email });
    if (!user) return;
    const token = crypto.randomBytes(32).toString('hex');
    await ResetToken.deleteMany({ user: user._id });
    await ResetToken.create({ user: user._id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
    const link = `${env.clientOrigins[0].replace(/\/$/, '')}/login?reset=${token}`;
    await queueMail(resetMail(user.email, link), { sensitive: true });
  } catch (err) {
    console.error('[auth] forgot password failed:', err.message);
  }
}

// Redeems a reset link. Deleting the row is the redemption, so a token can be used exactly once.
export async function reset(req, res) {
  const { token, password } = req.body;
  const row = await ResetToken.findOneAndDelete({ tokenHash: sha256(token), expiresAt: { $gt: new Date() } });
  if (!row) throw new AppError(400, 'This reset link is invalid or has expired. Ask for a new one.');
  const user = await User.findById(row.user).select('+passwordHash');
  if (!user) throw new AppError(400, 'This reset link is invalid or has expired. Ask for a new one.');
  user.passwordHash = await User.hashPassword(password);
  await user.save();
  await Promise.all([ResetToken.deleteMany({ user: user._id }), OtpChallenge.deleteMany({ user: user._id })]);
  res.status(204).end();
}

export async function logout(_req, res) {
  const { maxAge: _maxAge, ...opts } = cookieOptions();
  res.clearCookie(COOKIE_NAME, opts);
  res.status(204).end();
}

export async function me(req, res) {
  res.json({ user: req.user });
}

// Short-lived token for the Socket.IO handshake (the socket server may be on another domain
// than the httpOnly cookie).
export async function socketToken(req, res) {
  const token = jwt.sign({ sub: String(req.user._id), typ: 'socket' }, env.jwtSecret, { expiresIn: '2m' });
  res.json({ token });
}
