import { Activity } from '../models/Activity.js';
import { emitToBoard } from '../sockets/index.js';

// Saves an activity item and pushes it to everyone watching the board.
// `task` may be a task document or a { _id, title, number } snapshot.
export async function recordActivity({ board, actor, verb, task = null, meta = {}, createdAt }) {
  const boardId = board._id ?? board;
  const item = await Activity.create({
    board: boardId,
    actor: actor._id ?? actor,
    verb,
    task: task ? { _id: task._id, title: task.title, number: task.number } : null,
    meta,
    ...(createdAt ? { createdAt } : {}),
  });
  await item.populate([{ path: 'actor', select: 'name email hue' }]);
  emitToBoard(boardId, 'activity', { item });
  return item;
}
