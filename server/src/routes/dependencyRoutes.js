import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireBoardMember, requireBoardRole } from '../middleware/board.js';
import { validate } from '../middleware/validate.js';
import * as deps from '../controllers/dependencyController.js';
import * as v from '../validators/workflow.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

const r = Router();
r.use(requireAuth);

r.put('/:boardId/tasks/:taskId', validate({ params: v.depTaskParams }), requireBoardMember, requireBoardRole('editor'), validate({ body: v.blockedBySchema }), h(deps.setBlockedBy));
r.get('/:boardId/graph', validate({ params: v.boardIdParams }), requireBoardMember, h(deps.getGraph));

export default r;
