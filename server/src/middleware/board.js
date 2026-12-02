import { Board, ROLE_RANK } from '../models/Board.js';
import { AppError, notFound } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Loads the board in :boardId onto req.board and the caller's role onto req.boardRole.
// 404 when the board does not exist, 403 when the caller is not a member. A platform admin
// may read any board: they get req.boardRole = 'admin-readonly', which every write rejects.
export const requireBoardMember = asyncHandler(async (req, _res, next) => {
  const board = await Board.findById(req.params.boardId).populate([{ path: 'members.user', select: 'name email hue' }]);
  if (!board) throw notFound('Board');
  const role = board.roleOf(req.user._id);
  if (role) req.boardRole = role;
  else if (req.user.role === 'admin') req.boardRole = 'admin-readonly';
  else throw new AppError(403, 'You are not a member of this board');
  req.board = board;
  next();
});

// Allows members whose board role is at least `min` (viewer < editor < owner). Use after
// requireBoardMember. Admins viewing a board they are not in are never allowed to write.
export const requireBoardRole = (min) => (req, _res, next) => {
  if (req.boardRole === 'admin-readonly') return next(new AppError(403, 'Admins have read-only access to boards'));
  if ((ROLE_RANK[req.boardRole] ?? 0) < ROLE_RANK[min]) {
    return next(new AppError(403, min === 'owner' ? 'Only the board owner can do this' : 'You only have view access on this board'));
  }
  next();
};

// What the API calls the caller's role: an admin looking in from outside is shown as a viewer.
export const publicRole = (req) => (req.boardRole === 'admin-readonly' ? 'viewer' : req.boardRole);
