import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import * as share from '../controllers/shareController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireBoardMember, requireBoardRole } from '../middleware/board.js';
import { validate } from '../middleware/validate.js';
import * as s from '../validators/schemas.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

const r = Router();

const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (_req, res) => res.status(429).json({ message: 'Too many requests. Slow down a little.', retryAfterMinutes: 1 }),
});

// Declared first so "public" is never read as a board id.
r.get('/public/:token', publicLimiter, h(share.publicBoard));

const owner = [requireAuth, validate({ params: s.boardParams }), requireBoardMember, requireBoardRole('owner')];
r.get('/:boardId', ...owner, h(share.getShare));
r.post('/:boardId', ...owner, h(share.createShare));
r.delete('/:boardId', ...owner, h(share.revokeShare));

export default r;
