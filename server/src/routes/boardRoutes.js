import { Router } from 'express';
import * as boards from '../controllers/boardController.js';
import * as tasks from '../controllers/taskController.js';
import { dashboard } from '../controllers/dashboardController.js';
import { boardActivity } from '../controllers/meController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireBoardMember, requireBoardRole } from '../middleware/board.js';
import { validate } from '../middleware/validate.js';
import { uploadLimiter } from '../middleware/rateLimiters.js';
import { attachmentUpload } from '../middleware/upload.js';
import * as s from '../validators/schemas.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';

const r = Router();
r.use(requireAuth);

const onBoard = [validate({ params: s.boardParams }), requireBoardMember];
const owner = requireBoardRole('owner');
const editor = requireBoardRole('editor');
const anyMember = requireBoardRole('viewer'); // every real member, but not an admin looking in

// Boards
r.get('/', h(boards.listBoards));
r.post('/', validate({ body: s.boardCreateSchema }), h(boards.createBoard));
r.post('/join', validate({ body: s.joinSchema }), h(boards.joinBoard));
r.get('/:boardId', ...onBoard, h(boards.getBoard));
r.patch('/:boardId', ...onBoard, owner, validate({ body: s.boardUpdateSchema }), h(boards.updateBoard));
r.delete('/:boardId', ...onBoard, owner, h(boards.deleteBoard));
r.post('/:boardId/invite/rotate', ...onBoard, owner, h(boards.rotateInvite));
r.patch('/:boardId/members/:userId', validate({ params: s.memberParams }), requireBoardMember, owner, validate({ body: s.memberRoleSchema }), h(boards.setMemberRole));
r.delete('/:boardId/members/:userId', validate({ params: s.memberParams }), requireBoardMember, anyMember, h(boards.removeMember));

// Columns
r.post('/:boardId/columns', ...onBoard, editor, validate({ body: s.columnCreateSchema }), h(boards.addColumn));
r.patch('/:boardId/columns/:columnId', validate({ params: s.columnParams }), requireBoardMember, editor, validate({ body: s.columnUpdateSchema }), h(boards.updateColumn));
r.delete('/:boardId/columns/:columnId', validate({ params: s.columnParams }), requireBoardMember, editor, h(boards.deleteColumn));

// Dashboard and activity
r.get('/:boardId/dashboard', ...onBoard, h(dashboard));
r.get('/:boardId/activity', ...onBoard, validate({ query: s.activityQuerySchema }), h(boardActivity));

// Tasks. Every task route loads the task by id AND the board in the URL (see loadTask).
const onTask = [validate({ params: s.taskParams }), requireBoardMember];
r.get('/:boardId/tasks', ...onBoard, validate({ query: s.taskQuerySchema }), h(tasks.listTasks));
r.post('/:boardId/tasks', ...onBoard, editor, validate({ body: s.taskCreateSchema }), h(tasks.createTask));
r.get('/:boardId/tasks/:taskId', ...onTask, h(tasks.getTask));
r.patch('/:boardId/tasks/:taskId', ...onTask, editor, validate({ body: s.taskUpdateSchema }), h(tasks.updateTask));
r.post('/:boardId/tasks/:taskId/move', ...onTask, editor, validate({ body: s.taskMoveSchema }), h(tasks.moveTask));
r.delete('/:boardId/tasks/:taskId', ...onTask, editor, h(tasks.deleteTask));
r.post('/:boardId/tasks/:taskId/comments', ...onTask, editor, validate({ body: s.commentSchema }), h(tasks.addComment));
r.post('/:boardId/tasks/:taskId/attachments', ...onTask, editor, uploadLimiter, attachmentUpload, h(tasks.addAttachment));
r.delete(
  '/:boardId/tasks/:taskId/attachments/:attachmentId',
  validate({ params: s.attachmentParams }),
  requireBoardMember,
  editor,
  h(tasks.deleteAttachment),
);

export default r;
