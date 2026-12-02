// Rebuilds what the board looked like at a moment in the past.
//
// Exact when the flow ledger has the task: the ledger records every column a task entered and when, so the
// column at any instant is the last row at or before it. Older tasks (created before the ledger existed) have
// no rows, or only rows from partway through their life: those fall back to an estimate from how far through
// its life the task was (created to shipped), because only those two times are stored for every task.
//
// This file imports nothing so it can be tested in plain Node. The ledger itself is fetched by hooks/useFlow.js,
// which registers itself here (see `registerLedgerSource`), so `boardAt(tasks, columns, at)` keeps its signature.

let source = { rows: () => null, warm: () => {} };
export const registerLedgerSource = (s) => {
  source = s;
};

// Whether a replay bar is on screen, so other parts of the board (aging dots) can stand down while it is.
let active = false;
const listeners = new Set();
export const replayActive = { get: () => active, subscribe: (fn) => (listeners.add(fn), () => listeners.delete(fn)) };
export function setReplayActive(next) {
  if (active === next) return;
  active = next;
  listeners.forEach((fn) => fn());
}

const grouped = new WeakMap(); // rows array -> Map(taskId -> rows, oldest first)
function byTask(rows) {
  let map = grouped.get(rows);
  if (!map) {
    map = new Map();
    for (const r of rows) {
      const list = map.get(r.task);
      if (list) list.push(r);
      else map.set(r.task, [r]);
    }
    for (const list of map.values()) list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    grouped.set(rows, map);
  }
  return map;
}

// A task is fully recorded when its ledger starts with its creation.
const isComplete = (rows) => rows?.length > 0 && rows[0].fromCol == null;

// Where a task sat at `at` according to its complete ledger rows: a column id, or null if it did not exist
// (not created yet, or already deleted).
function columnAt(rows, at) {
  if (Date.parse(rows[0].at) > at) return null;
  let lo = 0;
  let hi = rows.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (Date.parse(rows[mid].at) <= at) lo = mid;
    else hi = mid - 1;
  }
  return rows[lo].toCol; // null once deleted
}

export function boardAt(tasks, columns, at, ledger = source.rows(tasks[0]?.board)) {
  const done = columns.find((c) => c.isDone);
  const known = new Map(columns.map((c) => [c._id, c]));
  const stages = columns.filter((c) => !c.isDone && !/backlog/i.test(c.name));
  const rowsOf = ledger ? byTask(ledger) : null;
  const out = [];

  const estimate = (t) => {
    const created = Date.parse(t.createdAt);
    if (!(created <= at)) return;
    const shipped = t.completedAt ? Date.parse(t.completedAt) : null;
    if (shipped == null || !done) out.push(t);
    else if (shipped <= at) out.push({ ...t, column: done._id });
    else if (stages.length) {
      const f = (at - created) / Math.max(1, shipped - created);
      const stage = stages[Math.min(stages.length - 1, Math.floor(f * stages.length))];
      out.push({ ...t, column: stage._id, completedAt: null });
    } else out.push({ ...t, completedAt: null });
  };

  for (const t of tasks) {
    const rows = rowsOf?.get(t._id);
    if (!isComplete(rows)) {
      estimate(t);
      continue;
    }
    const col = columnAt(rows, at);
    if (col == null) continue; // not created yet, or already deleted
    const column = known.get(col);
    if (!column) {
      estimate(t); // a column that has since been removed: the ledger cannot place it
      continue;
    }
    if (column.isDone) {
      const into = [...rows].reverse().find((r) => r.toCol === col && Date.parse(r.at) <= at);
      out.push({ ...t, column: col, completedAt: into?.at ?? t.completedAt });
    } else out.push({ ...t, column: col, completedAt: null });
  }
  return out;
}

// How much of a board's replay comes straight from the ledger: { exact, estimated } counts of tasks.
export function ledgerCoverage(tasks, ledger) {
  const rowsOf = ledger ? byTask(ledger) : null;
  let exact = 0;
  for (const t of tasks) if (isComplete(rowsOf?.get(t._id))) exact += 1;
  return { exact, estimated: tasks.length - exact };
}

// The span the replay plays over: from the first task, ledger row or board creation, to now.
export function replayRange(board, tasks) {
  source.warm(board?._id); // fetch the ledger now so it is ready when Replay is pressed
  const ledger = source.rows(board?._id);
  const starts = tasks.map((t) => Date.parse(t.createdAt)).filter(Number.isFinite);
  if (ledger?.length) starts.push(Date.parse(ledger[0].at));
  const boardStart = Date.parse(board.createdAt);
  const from = Math.min(...starts, Number.isFinite(boardStart) ? boardStart : Infinity);
  const to = Date.now();
  return { from: Number.isFinite(from) ? from : to - 86400000, to };
}
