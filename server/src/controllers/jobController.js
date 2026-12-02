import { QUEUES, queues } from '../services/queue.js';
import { AppError, notFound } from '../utils/AppError.js';

// Admin Jobs console: every queue with its counts and most recent jobs.
export async function list(_req, res) {
  res.json({ mode: queues.mode, queues: await queues.snapshot() });
}

export async function retry(req, res) {
  const { queue, id } = req.params;
  if (!QUEUES.includes(queue)) throw notFound('Queue');
  const result = await queues.retry(queue, id);
  if (result === 'not-found') throw notFound('Job');
  if (result === 'not-failed') throw new AppError(409, 'Only failed jobs can be retried');
  res.json({ ok: true });
}
