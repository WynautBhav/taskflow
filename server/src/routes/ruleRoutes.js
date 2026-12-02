import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireBoardMember, requireBoardRole } from '../middleware/board.js';
import { validate } from '../middleware/validate.js';
import * as rules from '../controllers/ruleController.js';
import * as v from '../validators/workflow.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

const r = Router();
r.use(requireAuth);

const onBoard = [validate({ params: v.boardIdParams }), requireBoardMember];
const onRule = [validate({ params: v.ruleParams }), requireBoardMember];
const editor = requireBoardRole('editor'); // owner or editor; viewers can read rules but not change them

r.get('/:boardId', ...onBoard, h(rules.listRules));
r.post('/:boardId', ...onBoard, editor, validate({ body: v.ruleCreateSchema }), h(rules.createRule));
r.patch('/:boardId/:ruleId', ...onRule, editor, validate({ body: v.ruleUpdateSchema }), h(rules.updateRule));
r.delete('/:boardId/:ruleId', ...onRule, editor, h(rules.deleteRule));

export default r;
