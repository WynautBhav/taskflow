import { Task } from '../models/Task.js';
import { AppError, notFound } from '../utils/AppError.js';
import { invalidateBoard } from '../services/cache.js';
import { recordActivity } from '../services/activity.js';
import { emitToBoard } from '../sockets/index.js';
import { buildGraph, findCycle, loadDeps } from '../services/graph.js';
import { TASK_POPULATE } from './taskController.js';
import '../services/rules.js'; // registers the unblock notifications on the events bus

// PUT /api/deps/:boardId/tasks/:taskId  { blockedBy: [taskId] }
// Replaces the task's blockers. Every blocker must be on the same board, and the new set may not
// close a loop (A waits on B waits on C waits on A): that answers 409 with the loop as `cycle`.
export async function setBlockedBy(req, res) {
  const { board, user } = req;
  const { taskId } = req.params;
  const { blockedBy } = req.body;
  // IDOR guard: the task is loaded together with the board from the URL.
  const task = await Task.findOne({ _id: taskId, board: board._id });
  if (!task) throw notFound('Task');

  if (blockedBy.length) {
    const found = await Task.countDocuments({ _id: { $in: blockedBy }, board: board._id });
    if (found !== blockedBy.length) throw new AppError(400, 'Blockers must be tasks on this board', { blockedBy: 'Blockers must be tasks on this board' });
  }
  const cycle = findCycle(await loadDeps(board._id), taskId, blockedBy);
  if (cycle) {
    const numbers = new Map((await Task.find({ _id: { $in: cycle } }).select('number')).map((t) => [String(t._id), t.number]));
    const names = cycle.map((id) => `${board.key}-${numbers.get(String(id))}`).join(' → ');
    return res.status(409).json({ message: `That would make a loop: ${names}`, cycle: cycle.map(String) });
  }

  const before = task.blockedBy.map(String).sort().join();
  task.blockedBy = blockedBy;
  await task.save();
  await task.populate(TASK_POPULATE);
  await invalidateBoard(board._id);
  if (before !== [...blockedBy].map(String).sort().join()) {
    await recordActivity({ board, actor: user, verb: 'updated', task, meta: { fields: ['dependencies'] } });
  }
  emitToBoard(board._id, 'task:updated', { task, actorId: String(user._id) });
  res.json({ task });
}

// GET /api/deps/:boardId/graph
export async function getGraph(req, res) {
  res.json(await buildGraph(req.board));
}
