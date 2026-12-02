import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis } from '../config/redis.js';

// Shared store in Redis when available so limits hold across server instances.
const store = (prefix) =>
  redis ? new RedisStore({ prefix: `rl:${prefix}:`, sendCommand: (...args) => redis.call(...args) }) : undefined;

const handler = (message) => (req, res, _next, options) => {
  const retryAfter = Math.ceil(options.windowMs / 1000 / 60);
  res.status(429).json({ message, retryAfterMinutes: retryAfter });
};

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: store('auth'),
  handler: handler('Too many login attempts. Try again in 15 minutes.'),
});

export const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => (req.user ? String(req.user._id) : ipKeyGenerator(req.ip)),
  store: store('upload'),
  handler: handler('Too many uploads. Try again in a few minutes.'),
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: store('api'),
  handler: handler('Too many requests. Slow down a little.'),
});

// Wrong sign-in codes from one address: 20 per 15 minutes across all challenges. Each challenge also
// locks itself after 5 wrong tries (see twoFactorController), which is the tighter limit.
export const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: store('otp'),
  handler: handler('Too many attempts. Try again in 15 minutes.'),
});

// "Forgot password" always answers 204, so it needs caps to stop mail bombing: 5 per address
// (whoever asks) and 20 per client address across all addresses.
const emailOf = (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '');
export const mailLimiter = [
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => emailOf(req) || ipKeyGenerator(req.ip),
    store: store('mail'),
    handler: handler('Too many requests. Try again in 15 minutes.'),
  }),
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: store('mail-ip'),
    handler: handler('Too many requests. Try again in 15 minutes.'),
  }),
];

// AI calls cost money and quota: a per-user hourly budget (10 breakdowns an hour).
export const aiLimiter = (limit = 10, prefix = 'ai') =>
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => (req.user ? String(req.user._id) : ipKeyGenerator(req.ip)),
    store: store(prefix),
    handler: handler(`AI request limit reached (${limit} per hour). Try again later.`),
  });
