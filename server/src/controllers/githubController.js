import crypto from 'node:crypto';
import { Board } from '../models/Board.js';
import { Task } from '../models/Task.js';
import { AppError, notFound } from '../utils/AppError.js';
import { invalidateBoard } from '../services/cache.js';
import { emitToBoard } from '../sockets/index.js';
import { recordActivity } from '../services/activity.js';
import { recordTransition } from '../services/events.js';
import { TASK_POPULATE } from './taskController.js';

const CLOSES = /\b(fix(?:e[sd])?|close[sd]?|resolve[sd]?)\s+([A-Z]{2,5})-(\d+)\b/gi;

const validSignature = (secret, raw, header) => {
  if (!secret || typeof header !== 'string' || !Buffer.isBuffer(raw)) return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`);
  const given = Buffer.from(header);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

// Moves one open task into the Done column, the way a person's move does (activity, ledger, socket).
async function completeTask(board, done, number, sha) {
  const task = await Task.findOne({ board: board._id, number, completedAt: null });
  if (!task || String(task.column) === String(done._id)) return false;
  // Same rule as automations: a card with unfinished blockers is not closed behind the team's back.
  if (task.blockedBy?.length && (await Task.exists({ _id: { $in: task.blockedBy }, completedAt: null }))) return 'blocked';
  const from = board.columns.id(task.column);
  const last = await Task.findOne({ board: board._id, column: done._id }).sort({ order: -1 }).select('order');
  const now = new Date();
  const moved = await Task.findOneAndUpdate(
    { _id: task._id, column: task.column, completedAt: null },
    { $set: { column: done._id, order: (last?.order ?? 0) + 1024, completedAt: now } },
    { returnDocument: 'after' },
  );
  if (!moved) return false;
  await moved.populate(TASK_POPULATE);
  await invalidateBoard(board._id);
  await recordActivity({ board, actor: board.owner, verb: 'completed', task: moved, meta: { from: from?.name, to: done.name, via: 'github', commit: sha } });
  await recordTransition({ type: 'task:moved', board, task: moved, fromCol: task.column, toCol: done._id, actor: null, at: now });
  emitToBoard(board._id, 'task:moved', { task: moved, actorId: 'github' });
  return true;
}

// POST /api/github/:boardId/webhook. The body is the raw Buffer (express.raw), signed with the board secret.
export async function webhook(req, res) {
  const board = await Board.findById(req.params.boardId).select('+githubSecret');
  if (!board) throw notFound('Board');
  if (!validSignature(board.githubSecret, req.body, req.get('x-hub-signature-256'))) throw new AppError(401, 'Invalid signature');
  const event = req.get('x-github-event');
  if (event === 'ping') return res.json({ ok: true });
  if (event !== 'push') return res.json({ moved: [], blocked: [] });

  let payload;
  try {
    payload = JSON.parse(req.body.toString('utf8'));
  } catch {
    throw new AppError(400, 'Body is not valid JSON');
  }
  const done = board.columns.find((c) => c.isDone);
  const wanted = new Map(); // number -> commit sha
  for (const commit of Array.isArray(payload.commits) ? payload.commits : []) {
    for (const m of String(commit?.message ?? '').matchAll(CLOSES)) {
      if (m[2].toUpperCase() === board.key) wanted.set(Number(m[3]), String(commit.id ?? '').slice(0, 7));
    }
  }
  const moved = [];
  const blocked = [];
  if (done) {
    for (const [number, sha] of wanted) {
      const result = await completeTask(board, done, number, sha);
      if (result === 'blocked') blocked.push(`${board.key}-${number}`);
      else if (result) moved.push(`${board.key}-${number}`);
    }
  }
  res.json({ moved, blocked });
}

export const config = (req, res) =>
  res.json({ connected: Boolean(req.boardSecret), webhookPath: `/api/github/${req.board._id}/webhook` });

// Rotates the secret. It is returned this once and never readable again.
export async function rotateSecret(req, res) {
  const secret = crypto.randomBytes(24).toString('hex');
  await Board.updateOne({ _id: req.board._id }, { $set: { githubSecret: secret } });
  res.json({ secret });
}

// Whether a secret is set, without ever loading its value onto the response.
export async function loadConnected(req, _res, next) {
  req.boardSecret = Boolean(await Board.exists({ _id: req.board._id, githubSecret: { $ne: null } }));
  next();
}
