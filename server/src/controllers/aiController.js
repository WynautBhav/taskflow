import { Task } from '../models/Task.js';
import { AppError, notFound } from '../utils/AppError.js';
import { aiConfigured, breakdownTask, planDayFor, standupFor } from '../services/ai.js';
import { cache } from '../services/cache.js';
import { queues } from '../services/queue.js';

export const status = (_req, res) => res.json({ configured: aiConfigured() });

// Suggests checklist items for a task. Nothing is saved: the client shows the suggestions and, once
// the person ticks the ones they want, saves them through the normal task update.
export async function breakdown(req, res) {
  const task = await Task.findOne({ _id: req.params.taskId, board: req.board._id }).select('title description labels checklist');
  if (!task) throw notFound('Task');
  res.json({ items: await breakdownTask(task) });
}

// Last 24 hours as Done / Doing / Blocked. Cached 5 minutes per board; any board write clears it.
export async function standup(req, res) {
  const { value, hit } = await cache.wrap(`board:${req.board._id}:standup`, 300, () => standupFor(req.board));
  res.set('X-Cache', hit ? 'HIT' : 'MISS').json(value);
}

// "Plan my day": the signed-in person's open tasks on this board, ordered for today. Nothing is saved.
export async function planDay(req, res) {
  res.json(await planDayFor(req.board, req.user._id, { note: req.body?.note || '' }));
}

// "Email me this": queued on the digest queue so a slow or failing mail provider never blocks the page.
export async function emailStandup(req, res) {
  const job = await queues.enqueue('digest', 'digest:standup', { userId: String(req.user._id), boardId: String(req.board._id) }, { label: `Standup for ${req.board.name}` }).catch(() => {
    throw new AppError(503, 'The job queue is not available right now. Try again shortly.');
  });
  res.status(202).json({ queued: true, jobId: job.id });
}
