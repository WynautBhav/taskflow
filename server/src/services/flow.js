import { Transition } from '../models/Transition.js';
import { Task } from '../models/Task.js';
import { DAY_MS, istDayKey, istDayStart } from '../utils/time.js';
import { percentile } from './forecast.js';
import { cache, boardKey } from './cache.js';
import { events } from './events.js';

// Flow metrics, all built from the Transition ledger (one row each time a task is created, changes
// column or is deleted). Functions that take rows are pure; the loaders and the CFD aggregation
// touch the database.
//
// Vocabulary
//   intake column  the first column that is not Done (Backlog on a default board). Work there has not started.
//   stint          the time since a task last left the intake column. Moving back to intake resets it.
//   cycle time     stint start to completedAt, for tasks that are done.
//   WIP age        stint start to now, for tasks that are started but not done.
//   throughput     tasks finished per calendar day (IST).

export const MIN_SLE_SAMPLES = 5; // an 85th percentile of fewer than five tasks is not a service level
export const THROUGHPUT_DAYS = 30;
const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
const id = (v) => (v == null ? null : String(v));

export const intakeColumnId = (board) => id((board.columns.find((c) => !c.isDone) ?? {})._id);
export const doneColumnIds = (board) => new Set(board.columns.filter((c) => c.isDone).map((c) => String(c._id)));

// Ledger rows for the board, oldest first, as plain objects with string ids.
export async function loadLedger(boardId, { from, to, limit } = {}) {
  const filter = { board: boardId };
  if (from || to) filter.at = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  let q = Transition.find(filter).sort({ at: 1, _id: 1 }).select('task fromCol toCol at actor').lean();
  if (limit) q = q.limit(limit);
  return (await q).map((r) => ({ _id: id(r._id), task: id(r.task), fromCol: id(r.fromCol), toCol: id(r.toCol), at: r.at, actor: id(r.actor) }));
}

export function groupByTask(rows) {
  const map = new Map();
  for (const row of rows) {
    const list = map.get(row.task);
    if (list) list.push(row);
    else map.set(row.task, [row]);
  }
  return map;
}

// When the task's current stint began, or null if it is (back) in the intake column or was deleted.
export function stintStart(taskRows, intakeId) {
  let start = null;
  for (const row of taskRows) {
    if (row.toCol == null || row.toCol === intakeId) start = null;
    else if (start == null) start = row.at;
  }
  return start;
}

// A task whose ledger begins at its creation can be measured exactly. One that was created before the
// ledger existed (its first row is a move) has an unknown start, so it is left out rather than guessed.
export const hasFullHistory = (taskRows) => taskRows.length > 0 && taskRows[0].fromCol == null;

export async function loadTasks(boardId) {
  const list = await Task.find({ board: boardId }).select('number title column completedAt').lean();
  return list.map((t) => ({ _id: id(t._id), number: t.number, title: t.title, column: id(t.column), completedAt: t.completedAt }));
}

// Cycle time of every finished task that can be measured, plus how many could not.
export function cycleTimes({ rowsByTask, tasks, intakeId }) {
  const points = [];
  let unmeasured = 0;
  for (const t of tasks) {
    if (!t.completedAt) continue;
    const rows = rowsByTask.get(t._id) ?? [];
    const start = hasFullHistory(rows) ? stintStart(rows, intakeId) : null;
    if (!start) {
      unmeasured += 1;
      continue;
    }
    const days = Math.max(0, (t.completedAt.getTime() - start.getTime()) / DAY_MS);
    points.push({ taskId: t._id, number: t.number, title: t.title, days: round(days, 2), startedAt: start, completedAt: t.completedAt });
  }
  points.sort((a, b) => a.completedAt - b.completedAt);
  return { points, unmeasured };
}

export function cycleSummary(points) {
  const days = points.map((p) => p.days);
  return { p50: percentile(days, 50), p85: percentile(days, 85), p95: percentile(days, 95) };
}

// { taskId: ageInDays } for tasks that have started and are not done.
export function wipAges({ rowsByTask, tasks, intakeId, doneIds, now }) {
  const aging = {};
  for (const t of tasks) {
    if (t.completedAt || t.column === intakeId || doneIds.has(t.column)) continue;
    const rows = rowsByTask.get(t._id) ?? [];
    const start = hasFullHistory(rows) ? stintStart(rows, intakeId) : null;
    if (start) aging[t._id] = round(Math.max(0, (now.getTime() - start.getTime()) / DAY_MS), 1);
  }
  return aging;
}

// The moment each task last finished (entered a Done column from a column that is not Done) and has
// not been reopened since. Deleted tasks keep their finish: the work was done.
export function finishTimes(rows, doneIds) {
  const finished = new Map();
  for (const row of rows) {
    const into = row.toCol != null && doneIds.has(row.toCol);
    const outOf = row.fromCol != null && doneIds.has(row.fromCol);
    if (into && !outOf) finished.set(row.task, row.at);
    else if (!into && row.toCol != null) finished.delete(row.task); // reopened
  }
  return [...finished.values()];
}

// Finished-task counts per IST day, oldest first, ending today. The window never reaches back before
// the board's first activity, so a board that is six days old does not get 24 empty days.
export function dailyThroughput({ rows, doneIds, now, days = THROUGHPUT_DAYS }) {
  const today = istDayStart(now).getTime();
  const firstAt = rows.length ? istDayStart(rows[0].at).getTime() : today;
  const startMs = Math.max(today - (days - 1) * DAY_MS, firstAt);
  const counts = new Map();
  for (const at of finishTimes(rows, doneIds)) {
    const key = istDayKey(at);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const out = [];
  for (let ms = startMs; ms <= today; ms += DAY_MS) out.push(counts.get(istDayKey(new Date(ms))) ?? 0);
  return out;
}

// Cumulative flow: how many tasks sat in each column at the end of each of the last `days` IST days.
// Each ledger row adds one to the column it enters and removes one from the column it leaves. Rows are
// summed per day and column, empty days are filled in ($densify), then a running total per column
// ($setWindowFields) gives the band heights. Stack the bands and the top edge is every task that existed.
export async function cumulativeFlow(board, { days = 30, now = new Date() } = {}) {
  const today = istDayStart(now);
  const end = new Date(today.getTime() + DAY_MS); // exclusive upper bound
  const windowStart = new Date(today.getTime() - (days - 1) * DAY_MS);
  const columns = board.columns.map((c) => ({ _id: String(c._id), name: c.name, color: c.color, isDone: c.isDone }));
  const first = await Transition.findOne({ board: board._id }).sort({ at: 1 }).select('at').lean();

  const byDay = new Map();
  if (first) {
    const firstDay = istDayStart(first.at);
    const rows = await Transition.aggregate([
      { $match: { board: board._id, at: { $lt: end } } },
      {
        $project: {
          day: { $dateTrunc: { date: '$at', unit: 'day', timezone: '+05:30' } },
          moves: { $concatArrays: [[{ col: '$toCol', d: 1 }], [{ col: '$fromCol', d: -1 }]] },
        },
      },
      { $unwind: '$moves' },
      { $match: { 'moves.col': { $ne: null } } },
      { $group: { _id: { day: '$day', col: '$moves.col' }, delta: { $sum: '$moves.d' } } },
      { $project: { _id: 0, day: '$_id.day', col: '$_id.col', delta: 1 } },
      { $densify: { field: 'day', partitionByFields: ['col'], range: { step: 1, unit: 'day', bounds: [firstDay, end] } } },
      // Days $densify made up have no delta: make it 0 first. (Summing { $ifNull: ['$delta', 0] } inside the window
      // gave wrong totals on those days in MongoDB 8.2, so the window only ever sums a plain field.)
      { $set: { delta: { $ifNull: ['$delta', 0] } } },
      { $sort: { col: 1, day: 1 } },
      { $setWindowFields: { partitionBy: '$col', sortBy: { day: 1 }, output: { count: { $sum: '$delta', window: { documents: ['unbounded', 'current'] } } } } },
      { $match: { day: { $gte: windowStart } } },
    ]);
    for (const r of rows) {
      const key = istDayKey(r.day);
      if (!byDay.has(key)) byDay.set(key, {});
      byDay.get(key)[String(r.col)] = Math.max(0, r.count); // a task from before the ledger can leave a column it never "entered"
    }
  }

  const out = [];
  for (let ms = windowStart.getTime(); ms <= today.getTime(); ms += DAY_MS) {
    const day = istDayKey(new Date(ms));
    const got = byDay.get(day) ?? {};
    const counts = Object.fromEntries(columns.map((c) => [c._id, got[c._id] ?? 0]));
    out.push({ day, counts, total: Object.values(counts).reduce((n, v) => n + v, 0) });
  }
  return { columns, days: out, hasData: Boolean(first) };
}

// The controllers clear the board's cache before they write the ledger row, so a flow request that lands
// in between could cache the old picture for a minute. The events bus fires after the row is written:
// clear the flow keys again then. Called once, when the router is loaded.
let watching = false;
export function watchLedger() {
  if (watching) return;
  watching = true;
  for (const type of ['task:created', 'task:moved', 'task:deleted']) {
    events.on(type, ({ board }) => cache.invalidate(`${boardKey(board._id ?? board)}flow:`));
  }
}
