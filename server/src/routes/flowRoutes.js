import { Router } from 'express';
import * as flow from '../controllers/flowController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireBoardMember } from '../middleware/board.js';
import { validate } from '../middleware/validate.js';
import * as v from '../validators/flow.js';
import { watchLedger } from '../services/flow.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

// Flow analytics for one board. Any member (and a platform admin looking in) can read; nothing here writes.
watchLedger();

const r = Router();
r.use(requireAuth);

const onBoard = [validate({ params: v.boardParams }), requireBoardMember];
r.get('/:boardId/transitions', ...onBoard, validate({ query: v.transitionsQuery }), h(flow.transitions));
r.get('/:boardId/aging', ...onBoard, h(flow.aging));
r.get('/:boardId/cfd', ...onBoard, validate({ query: v.cfdQuery }), h(flow.cfd));
r.get('/:boardId/cycle-time', ...onBoard, h(flow.cycleTime));
r.get('/:boardId/forecast', ...onBoard, validate({ query: v.forecastQuery }), h(flow.forecast));

export default r;
