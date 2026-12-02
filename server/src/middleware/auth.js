import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const COOKIE_NAME = 'tf_token';

export const cookieOptions = () => ({
  httpOnly: true,
  secure: env.isProd,
  sameSite: env.isProd ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/',
});

export const signToken = (userId) => jwt.sign({ sub: String(userId), typ: 'session' }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

// Verifies the session cookie and loads the user onto req.user.
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new AppError(401, 'Please log in to continue');
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError(401, 'Your session has expired, please log in again');
  }
  if (payload.typ !== 'session') throw new AppError(401, 'Invalid session');
  const user = await User.findById(payload.sub);
  if (!user) throw new AppError(401, 'Account no longer exists');
  req.user = user;
  next();
});

// Allows only the listed roles. Use after requireAuth.
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(new AppError(403, 'You do not have permission to do this'));
  next();
};
