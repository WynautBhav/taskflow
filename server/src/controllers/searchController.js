import { Board } from '../models/Board.js';
import { Task } from '../models/Task.js';

// ---- the text index: title 10, labels 5, description 1.
// Created on first use (idempotent), so the Task model does not have to declare it.
const TEXT_INDEX = { title: 'text', labels: 'text', description: 'text' };
const TEXT_OPTIONS = { name: 'task_text_v1', weights: { title: 10, labels: 5, description: 1 } };
let indexReady = null;
export const ensureTextIndex = () => (indexReady ??= Task.collection.createIndex(TEXT_INDEX, TEXT_OPTIONS).catch((err) => {
  indexReady = null;
  throw err;
}));

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// $text treats "quotes" as phrases and a leading "-" as NOT: people typing a search mean neither.
const plain = (q) => q.replace(/["\\]/g, ' ').replace(/(^|\s)-+/g, '$1').replace(/\s+/g, ' ').trim();
const terms = (q) => plain(q).toLowerCase().split(' ').filter(Boolean).slice(0, 6);

const publicTask = ({ reminders: _r, __v, attachments = [], ...t }) => ({ ...t, attachments: attachments.map(({ publicId: _p, ...a }) => a) });

// Score for the prefix fallback, on the same weights as the index: every typed word must start a word
// in the title, a label or the description; title hits count 10, label hits 5, description hits 1.
export function prefixScore(task, words) {
  const starts = (text, w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(w)}`, 'iu').test(text);
  let score = 0;
  for (const w of words) {
    const inTitle = starts(task.title ?? '', w);
    const inLabels = (task.labels ?? []).some((l) => starts(l, w));
    const inDesc = starts(task.description ?? '', w);
    if (!inTitle && !inLabels && !inDesc) return 0;
    score += (inTitle ? 10 : 0) + (inLabels ? 5 : 0) + (inDesc ? 1 : 0);
  }
  return score;
}

async function textSearch(boardIds, q, limit) {
  const run = () =>
    Task.find({ board: { $in: boardIds }, $text: { $search: plain(q) } }, { score: { $meta: 'textScore' } })
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .lean();
  try {
    return await run();
  } catch (err) {
    if (err.code !== 27) throw err; // IndexNotFound: the index was dropped (a test reset); rebuild and retry once
    indexReady = null;
    await ensureTextIndex();
    return run();
  }
}

// Words that start a word anywhere in the title, a label or the description. Used to fill the list
// when the index finds few results (a half-typed word, or a word the index stems differently).
async function prefixSearch(boardIds, words, limit) {
  const matchesWord = (w) => {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(w)}`, 'iu');
    return { $or: [{ title: re }, { labels: re }, { description: re }] };
  };
  const rows = await Task.find({ board: { $in: boardIds }, $and: words.map(matchesWord) }).limit(limit * 4).lean();
  return rows.map((t) => ({ ...t, score: prefixScore(t, words) })).filter((t) => t.score > 0);
}

// GET /api/search?q=
// Only boards the caller belongs to: the member filter is part of the same query that finds the tasks,
// so a task id or a word from someone else's board can never come back.
export async function search(req, res) {
  const { q, limit } = req.query;
  const boards = await Board.find({ 'members.user': req.user._id }).select('name key').lean();
  if (!boards.length) return res.json({ results: [] });
  const boardIds = boards.map((b) => b._id);
  const boardById = new Map(boards.map((b) => [String(b._id), b]));
  await ensureTextIndex();

  const found = new Map();
  const add = (t, score) => {
    const key = String(t._id);
    const prev = found.get(key);
    if (!prev || score > prev.score) found.set(key, { ...t, score });
  };

  // "FEST-12" jumps straight to that task (a big boost, so it is first).
  const ref = /^([A-Za-z]{2,5})-(\d{1,6})$/.exec(plain(q));
  if (ref) {
    const wanted = boards.filter((b) => b.key === ref[1].toUpperCase()).map((b) => b._id);
    if (wanted.length) for (const t of await Task.find({ board: { $in: wanted }, number: Number(ref[2]) }).lean()) add(t, 100);
  }

  const words = terms(q);
  if (words.length) {
    for (const t of await textSearch(boardIds, q, limit)) add(t, t.score);
    // Fill up with prefix matches ("logi" finds "login"); text hits keep their own score when they have one.
    if (found.size < limit) for (const t of await prefixSearch(boardIds, words, limit)) add(t, t.score);
  }

  const top = [...found.values()].sort((a, b) => b.score - a.score || a.number - b.number).slice(0, limit);
  await Task.populate(top, [{ path: 'assignees', select: 'name email hue' }]);
  res.json({
    results: top.map(({ score, ...t }) => ({
      task: publicTask(t),
      board: { _id: boardById.get(String(t.board))._id, name: boardById.get(String(t.board)).name, key: boardById.get(String(t.board)).key },
      score: Math.round(score * 100) / 100,
    })),
  });
}
