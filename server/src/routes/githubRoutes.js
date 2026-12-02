import { Router } from 'express';
import express from 'express';
import cookieParser from 'cookie-parser';
import * as github from '../controllers/githubController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireBoardMember, requireBoardRole } from '../middleware/board.js';
import { validate } from '../middleware/validate.js';
import * as s from '../validators/schemas.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { apiLimiter } from '../middleware/rateLimiters.js';

const r = Router();
// Mounted before the global /api limiter in app.js, so it applies the same per-IP limit itself.
r.use(apiLimiter);

// Public, signed by GitHub: the raw bytes are what the HMAC covers.
r.post('/:boardId/webhook', validate({ params: s.boardParams }), express.raw({ type: 'application/json', limit: '1mb' }), h(github.webhook));

// Owner-only management. This router sits before cookie-parser in app.js, so parse cookies here.
const owner = [cookieParser(), requireAuth, validate({ params: s.boardParams }), requireBoardMember, requireBoardRole('owner')];
r.get('/:boardId/config', ...owner, h(github.loadConnected), github.config);
r.post('/:boardId/secret', ...owner, h(github.rotateSecret));

export default r;
