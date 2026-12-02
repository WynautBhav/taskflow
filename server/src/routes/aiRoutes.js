import { Router } from 'express';
import * as c from '../controllers/aiController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireBoardMember, requireBoardRole } from '../middleware/board.js';
import { aiLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { boardParams, planBody, taskParams } from '../validators/schemas.js';
import { aiConfigured } from '../services/ai.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

// 503 before anything else when there is no API key, so a missing key never uses up the hourly budget.
const needsKey = (_req, _res, next) => (aiConfigured() ? next() : next(new AppError(503, 'AI is not configured on this server')));
const breakdownLimit = aiLimiter(10, 'ai');
const standupLimit = aiLimiter(30, 'standup');

const r = Router();
r.use(requireAuth);
r.get('/status', h(c.status));
r.post('/:boardId/tasks/:taskId/breakdown', validate({ params: taskParams }), requireBoardMember, requireBoardRole('editor'), needsKey, breakdownLimit, h(c.breakdown));
r.get('/:boardId/standup', validate({ params: boardParams }), requireBoardMember, standupLimit, h(c.standup));
r.post('/:boardId/standup/email', validate({ params: boardParams }), requireBoardMember, standupLimit, h(c.emailStandup));
r.post('/:boardId/plan', validate({ params: boardParams, body: planBody }), requireBoardMember, standupLimit, h(c.planDay));
export default r;
