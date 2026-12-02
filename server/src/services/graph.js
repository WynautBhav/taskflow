import { Transition } from '../models/Transition.js';
import { Task } from '../models/Task.js';

const DAY_MS = 86_400_000;
const sid = (x) => String(x._id ?? x);

// ---------------------------------------------------------------------------------------------
// Pure graph helpers. A task lists the tasks it is blocked by; an edge runs blocker -> blocked.
// `deps` below is a Map<taskId, string[]> of blockedBy ids.
// ---------------------------------------------------------------------------------------------

// Would giving `taskId` the blockers `blockers` close a loop? Returns the loop as an id path that
// starts and ends with taskId ([A, B, C, A]: A waits on B, B waits on C, C waits on A), or null.
// Iterative depth-first search with a visited set, so every task is expanded at most once: it always
// terminates, in O(tasks + edges), and it cannot overflow the stack on a long chain.
export function findCycle(deps, taskId, blockers) {
  const target = String(taskId);
  for (const start of blockers.map(String)) {
    if (start === target) return [target, target];
    const parent = new Map([[start, null]]);
    const stack = [start];
    while (stack.length) {
      const node = stack.pop();
      for (const next of deps.get(node) ?? []) {
        const n = String(next);
        if (n === target) {
          const path = [node];
          for (let p = parent.get(node); p; p = parent.get(p)) path.push(p);
          return [target, ...path.reverse(), target];
        }
        if (!parent.has(n)) {
          parent.set(n, node);
          stack.push(n);
        }
      }
    }
  }
  return null;
}

// Kahn's algorithm: blockers come before the tasks they block. Ties go to the lower task number so the
// order is stable. `order` is shorter than `nodes` only if there is a loop (which the API refuses to store).
export function topoSort(nodes, edges) {
  const indeg = new Map(nodes.map((n) => [n.id, 0]));
  const out = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    if (!indeg.has(e.from) || !indeg.has(e.to)) continue;
    indeg.set(e.to, indeg.get(e.to) + 1);
    out.get(e.from).push(e.to);
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ready = nodes.filter((n) => indeg.get(n.id) === 0).sort((a, b) => a.number - b.number);
  const order = [];
  while (ready.length) {
    const n = ready.shift();
    order.push(n.id);
    for (const next of out.get(n.id)) {
      indeg.set(next, indeg.get(next) - 1);
      if (indeg.get(next) === 0) {
        ready.push(byId.get(next));
        ready.sort((a, b) => a.number - b.number);
      }
    }
  }
  return order;
}

// Longest chain by total `weight`, on the tasks that still have to be done. One pass over the
// topological order: best[n] = weight[n] + max(best[blocker]). O(tasks + edges) on a DAG.
// Ties prefer the longer chain, then the lower task numbers, so the answer is deterministic.
export function criticalPath(nodes, edges, order) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const into = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) into.get(e.to)?.push(e.from);
  const best = new Map();
  const prev = new Map();
  const better = (a, b) => a.cost > b.cost + 1e-9 || (Math.abs(a.cost - b.cost) <= 1e-9 && (a.len > b.len || (a.len === b.len && a.tie < b.tie)));
  for (const id of order) {
    const n = byId.get(id);
    const own = n.done ? 0 : n.weight;
    let pick = null;
    for (const from of into.get(id)) {
      const b = best.get(from);
      if (!pick || better({ ...b, tie: byId.get(from).number }, { ...pick.b, tie: byId.get(pick.from).number })) pick = { from, b };
    }
    const base = pick?.b ?? { cost: 0, len: 0 };
    best.set(id, { cost: base.cost + own, len: base.len + (n.done ? 0 : 1) });
    if (pick) prev.set(id, pick.from);
  }
  let end = null;
  for (const id of order) {
    const n = byId.get(id);
    if (n.done) continue;
    const cur = { ...best.get(id), tie: n.number };
    if (!end || better(cur, { ...best.get(end), tie: byId.get(end).number })) end = id;
  }
  if (!end) return { path: [], days: 0 };
  const path = [];
  for (let id = end; id; id = prev.get(id)) if (!byId.get(id).done) path.push(id);
  return { path: path.reverse(), days: best.get(end).cost };
}

// ---------------------------------------------------------------------------------------------
// Database side
// ---------------------------------------------------------------------------------------------

const median = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Median cycle time of the board's finished tasks, in days: the first move out of the first column
// (or the task's creation, when it was made further along) until completedAt. Falls back to 1 day
// when nothing has finished yet. Cycles under ~15 minutes are ignored, so an instant drag cannot drag the median to 0.
export async function medianCycleDays(board) {
  const first = board.columns[0]?._id;
  const done = await Task.find({ board: board._id, completedAt: { $ne: null } }).select('completedAt createdAt').lean();
  if (!done.length) return { days: 1, samples: 0 };
  const rows = await Transition.find({ board: board._id, task: { $in: done.map((t) => t._id) }, toCol: { $ne: null } })
    .sort({ at: 1 })
    .select('task fromCol at')
    .lean();
  const started = new Map();
  for (const r of rows) {
    const key = String(r.task);
    if (started.has(key)) continue;
    // The creation row has no fromCol; a later move out of the first column is the real start.
    if (r.fromCol && String(r.fromCol) === String(first)) started.set(key, r.at);
  }
  const days = done
    .map((t) => (t.completedAt - (started.get(String(t._id)) ?? t.createdAt)) / DAY_MS)
    .filter((d) => d >= 0.01); // under ~15 minutes is a drag, not a cycle
  const m = median(days);
  return { days: m == null ? 1 : Math.round(m * 100) / 100, samples: days.length };
}

// The dependency graph of a board: every task that blocks or is blocked, with layers for drawing.
export async function buildGraph(board) {
  const tasks = await Task.find({ board: board._id }).select('number title column completedAt blockedBy').lean();
  const byId = new Map(tasks.map((t) => [sid(t), t]));
  const edges = [];
  for (const t of tasks) for (const b of t.blockedBy ?? []) if (byId.has(sid(b))) edges.push({ from: sid(b), to: sid(t) });
  const involved = new Set(edges.flatMap((e) => [e.from, e.to]));
  const cycle = await medianCycleDays(board);
  const nodes = tasks
    .filter((t) => involved.has(sid(t)))
    .map((t) => ({
      id: sid(t),
      number: t.number,
      title: t.title,
      column: sid(t.column),
      done: Boolean(t.completedAt),
      weight: cycle.days,
    }));
  const order = topoSort(nodes, edges);
  // Layer = how many blockers deep: 0 for tasks nothing blocks them, else one past their deepest blocker.
  const layer = new Map();
  for (const id of order) {
    const ls = edges.filter((e) => e.to === id).map((e) => layer.get(e.from));
    layer.set(id, ls.length ? Math.max(...ls) + 1 : 0);
  }
  const crit = criticalPath(nodes, edges, order);
  const onPath = new Set(crit.path);
  const openBlockers = new Map();
  for (const e of edges) if (!byId.get(e.from).completedAt) openBlockers.set(e.to, (openBlockers.get(e.to) ?? 0) + 1);
  return {
    nodes: nodes.map((n) => ({ ...n, layer: layer.get(n.id) ?? 0, blockedBy: openBlockers.get(n.id) ?? 0, critical: onPath.has(n.id) })),
    edges: edges.map((e) => ({ ...e, critical: onPath.has(e.from) && onPath.has(e.to) && crit.path.indexOf(e.to) === crit.path.indexOf(e.from) + 1 })),
    order,
    criticalPath: crit.path,
    criticalDays: Math.round(crit.days * 100) / 100,
    medianCycleDays: cycle.days,
    samples: cycle.samples,
  };
}

// For the dependency API: every task on the board mapped to its blockers.
export async function loadDeps(boardId) {
  const rows = await Task.find({ board: boardId }).select('blockedBy').lean();
  return new Map(rows.map((t) => [sid(t), (t.blockedBy ?? []).map(String)]));
}
