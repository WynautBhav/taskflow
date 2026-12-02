import crypto from 'node:crypto';
import { Board } from '../models/Board.js';
import { Task } from '../models/Task.js';
import { notFound } from '../utils/AppError.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

const initialsOf = (name = '') =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export async function getShare(req, res) {
  const b = await Board.findById(req.board._id).select('+shareToken');
  res.json({ token: b?.shareToken ?? null });
}

export async function createShare(req, res) {
  const token = crypto.randomBytes(24).toString('base64url');
  await Board.updateOne({ _id: req.board._id }, { $set: { shareToken: token } });
  res.json({ token });
}

export async function revokeShare(req, res) {
  await Board.updateOne({ _id: req.board._id }, { $set: { shareToken: null } });
  res.status(204).end();
}

// Read-only snapshot for anyone holding the link. Whitelisted fields only: no emails, ids of
// people, descriptions, comments, attachments or invite code.
export async function publicBoard(req, res) {
  res.set('Cache-Control', 'no-store');
  const { token } = req.params;
  if (!TOKEN_RE.test(token)) throw notFound('Board');
  const board = await Board.findOne({ shareToken: token }).select('name key columns._id columns.name columns.isDone updatedAt');
  if (!board) throw notFound('Board');
  const tasks = await Task.find({ board: board._id })
    .select('number title column priority labels due completedAt assignees updatedAt')
    .populate('assignees', 'name')
    .sort({ column: 1, order: 1 })
    .lean();
  const latest = tasks.reduce((m, t) => (t.updatedAt > m ? t.updatedAt : m), board.updatedAt);
  res.json({
    board: { name: board.name, key: board.key, columns: board.columns.map((c) => ({ _id: c._id, name: c.name, isDone: c.isDone })) },
    tasks: tasks.map((t) => ({
      _id: t._id,
      number: t.number,
      title: t.title,
      column: t.column,
      priority: t.priority,
      labels: t.labels,
      dueDate: t.due,
      completedAt: t.completedAt,
      assignees: (t.assignees ?? []).map((u) => initialsOf(u.name)),
    })),
    updatedAt: latest,
  });
}
