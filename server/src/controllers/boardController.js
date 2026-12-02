import { Board, DEFAULT_COLUMNS, uniqueInviteCode } from '../models/Board.js';
import { Task } from '../models/Task.js';
import { Comment } from '../models/Comment.js';
import { Activity } from '../models/Activity.js';
import { Notification } from '../models/Notification.js';
import { Transition } from '../models/Transition.js';
import { AppError, notFound } from '../utils/AppError.js';
import { invalidateBoard } from '../services/cache.js';
import { emitToBoard, kickFromBoard } from '../sockets/index.js';
import { recordActivity } from '../services/activity.js';
import { destroyFiles } from '../services/files.js';
import { publicRole } from '../middleware/board.js';

const populateBoard = (q) => q.populate([{ path: 'members.user', select: 'name email hue' }]);
const reload = (id) => populateBoard(Board.findById(id));

// Default key from the name: initials of up to 5 words ("Campus Fest App" -> CFA), or the
// first letters of a single word ("Placements" -> PLA).
function keyFromName(name) {
  const words = name.toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter(Boolean);
  let key = words.length > 1 ? words.slice(0, 5).map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 3);
  if (key.length < 2) key = `${key}${'BOARD'}`.slice(0, 2);
  return key;
}

export async function listBoards(req, res) {
  const boards = await populateBoard(Board.find({ 'members.user': req.user._id }).sort({ createdAt: 1 }));
  const counts = await Task.aggregate([
    { $match: { board: { $in: boards.map((b) => b._id) } } },
    { $group: { _id: '$board', taskCount: { $sum: 1 }, doneCount: { $sum: { $cond: [{ $ifNull: ['$completedAt', false] }, 1, 0] } } } },
  ]);
  const byBoard = new Map(counts.map((c) => [String(c._id), c]));
  res.json({
    boards: boards.map((b) => {
      const myRole = b.roleOf(req.user._id);
      const c = byBoard.get(String(b._id));
      return { ...b.present(myRole), myRole, taskCount: c?.taskCount ?? 0, doneCount: c?.doneCount ?? 0 };
    }),
  });
}

export async function createBoard(req, res) {
  const { name, key = keyFromName(req.body.name), color } = req.body;
  const board = await Board.create({
    name,
    key,
    ...(color ? { color } : {}),
    owner: req.user._id,
    inviteCode: await uniqueInviteCode(),
    members: [{ user: req.user._id, role: 'owner' }],
    columns: DEFAULT_COLUMNS,
  });
  const full = await reload(board._id);
  await invalidateBoard(board._id);
  res.status(201).json({ board: full.present('owner') });
}

export async function getBoard(req, res) {
  const myRole = publicRole(req);
  res.json({ board: req.board.present(myRole), myRole, adminView: req.boardRole === 'admin-readonly' });
}

export async function updateBoard(req, res) {
  const { name, color } = req.body;
  if (name !== undefined) req.board.name = name;
  if (color !== undefined) req.board.color = color;
  await req.board.save();
  await invalidateBoard(req.board._id);
  const board = await reload(req.board._id);
  emitToBoard(board._id, 'board:updated', { board: board.present('viewer') });
  res.json({ board: board.present('owner') });
}

export async function deleteBoard(req, res) {
  const id = req.board._id;
  const withFiles = await Task.find({ board: id, 'attachments.0': { $exists: true } }).select('attachments.publicId');
  await Promise.all([Task.deleteMany({ board: id }), Comment.deleteMany({ board: id }), Activity.deleteMany({ board: id }), Notification.deleteMany({ board: id }), Transition.deleteMany({ board: id })]);
  await Board.deleteOne({ _id: id });
  destroyFiles(withFiles.flatMap((t) => t.attachments.map((a) => a.publicId)));
  await invalidateBoard(id);
  await kickFromBoard(id);
  res.status(204).end();
}

export async function joinBoard(req, res) {
  const found = await Board.findOne({ inviteCode: req.body.inviteCode }).select('_id members');
  if (!found) throw notFound('Invite code');
  if (!found.roleOf(req.user._id)) {
    await Board.updateOne({ _id: found._id, 'members.user': { $ne: req.user._id } }, { $push: { members: { user: req.user._id, role: 'editor' } } });
    await invalidateBoard(found._id);
    await recordActivity({ board: found._id, actor: req.user, verb: 'joined' });
  }
  const board = await reload(found._id);
  emitToBoard(board._id, 'board:updated', { board: board.present('viewer') });
  res.json({ board: board.present(board.roleOf(req.user._id)) });
}

export async function rotateInvite(req, res) {
  req.board.inviteCode = await uniqueInviteCode();
  await req.board.save();
  res.json({ inviteCode: req.board.inviteCode });
}

export async function setMemberRole(req, res) {
  const { userId } = req.params;
  const role = req.board.roleOf(userId);
  if (!role) throw notFound('Member');
  if (role === 'owner') throw new AppError(400, 'The owner role cannot be changed');
  await Board.updateOne({ _id: req.board._id }, { $set: { 'members.$[m].role': req.body.role } }, { arrayFilters: [{ 'm.user': userId }] });
  await invalidateBoard(req.board._id);
  const board = await reload(req.board._id);
  emitToBoard(board._id, 'board:updated', { board: board.present('viewer') });
  res.json({ board: board.present('owner') });
}

// The owner may remove anyone; a member may remove themself (leave). The owner cannot leave.
export async function removeMember(req, res) {
  const { userId } = req.params;
  const isSelf = userId === String(req.user._id);
  const role = req.board.roleOf(userId);
  if (!role) throw notFound('Member');
  if (role === 'owner') throw new AppError(400, 'The owner cannot leave the board. Delete the board instead');
  if (!isSelf && req.boardRole !== 'owner') throw new AppError(403, 'Only the board owner can remove members');

  await Board.updateOne({ _id: req.board._id }, { $pull: { members: { user: userId } } });
  await Task.updateMany({ board: req.board._id, assignees: userId }, { $pull: { assignees: userId } });
  // Their notifications for this board would only lead to a 403 now.
  await Notification.deleteMany({ board: req.board._id, user: userId });
  await invalidateBoard(req.board._id);
  await kickFromBoard(req.board._id, userId);
  const board = await reload(req.board._id);
  emitToBoard(board._id, 'board:updated', { board: board.present('viewer') });
  res.json({ board: board.present(board.roleOf(req.user._id)) });
}

async function saveColumns(req, res) {
  await req.board.save();
  await invalidateBoard(req.board._id);
  const board = await reload(req.board._id);
  emitToBoard(board._id, 'board:updated', { board: board.present('viewer') });
  res.json({ board: board.present(publicRole(req)) });
}

export async function addColumn(req, res) {
  req.board.columns.push({ name: req.body.name, ...(req.body.color ? { color: req.body.color } : {}), isDone: false });
  await saveColumns(req, res);
}

export async function updateColumn(req, res) {
  const column = req.board.columns.id(req.params.columnId);
  if (!column) throw notFound('Column');
  if (req.body.name !== undefined) column.name = req.body.name;
  if (req.body.color !== undefined) column.color = req.body.color;
  if (req.body.wipLimit !== undefined) column.wipLimit = req.body.wipLimit;
  await saveColumns(req, res);
}

export async function deleteColumn(req, res) {
  const column = req.board.columns.id(req.params.columnId);
  if (!column) throw notFound('Column');
  if (req.board.columns.length <= 1) throw new AppError(409, 'A board needs at least one column');
  if (column.isDone) throw new AppError(409, 'The Done column cannot be deleted; tasks are completed by moving them there');
  if (await Task.exists({ board: req.board._id, column: column._id })) throw new AppError(409, 'Move or delete the tasks in this column first');
  column.deleteOne();
  await saveColumns(req, res);
}
