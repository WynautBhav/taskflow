import { Task, PRIORITIES } from '../models/Task.js';
import { cache, boardKey } from '../services/cache.js';
import { DAY_MS, istDayKey, istDayStart } from '../utils/time.js';

const isOpen = { $cond: [{ $ifNull: ['$completedAt', false] }, 0, 1] };
const isDone = { $cond: [{ $ifNull: ['$completedAt', false] }, 1, 0] };
const publicUser = (u) => ({ _id: u._id, id: u._id, name: u.name, email: u.email, hue: u.hue });

async function compute(board) {
  const now = new Date();
  const soonEnd = new Date(now.getTime() + 48 * 3600 * 1000);
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const today = istDayStart(now);

  const [facets] = await Task.aggregate([
    { $match: { board: board._id } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              open: { $sum: isOpen },
              done: { $sum: isDone },
              overdue: { $sum: { $cond: [{ $and: [{ $gt: ['$due', null] }, { $lt: ['$due', now] }, { $eq: [isOpen, 1] }] }, 1, 0] } },
              dueSoon: { $sum: { $cond: [{ $and: [{ $gte: ['$due', now] }, { $lte: ['$due', soonEnd] }, { $eq: [isOpen, 1] }] }, 1, 0] } },
              doneThisWeek: { $sum: { $cond: [{ $gte: ['$completedAt', weekAgo] }, 1, 0] } },
            },
          },
        ],
        byColumn: [{ $group: { _id: '$column', count: { $sum: 1 } } }],
        byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
        workload: [
          { $unwind: '$assignees' },
          { $group: { _id: '$assignees', open: { $sum: isOpen }, done: { $sum: isDone } } },
        ],
        burn: [{ $project: { _id: 0, createdAt: 1, completedAt: 1 } }],
      },
    },
  ]);

  const t = facets.totals[0] ?? { total: 0, open: 0, done: 0, overdue: 0, dueSoon: 0, doneThisWeek: 0 };
  const columnCounts = new Map(facets.byColumn.map((c) => [String(c._id), c.count]));
  const priorityCounts = new Map(facets.byPriority.map((p) => [p._id, p.count]));
  const load = new Map(facets.workload.map((w) => [String(w._id), w]));

  // Open tasks at the end of each of the last 14 IST days (today included).
  const burndown = Array.from({ length: 14 }, (_, i) => {
    const dayStart = new Date(today.getTime() - (13 - i) * DAY_MS);
    const dayEnd = dayStart.getTime() + DAY_MS;
    const open = facets.burn.filter((x) => x.createdAt.getTime() < dayEnd && !(x.completedAt && x.completedAt.getTime() < dayEnd)).length;
    return { day: istDayKey(dayStart), open };
  });

  return {
    total: t.total,
    open: t.open,
    done: t.done,
    overdue: t.overdue,
    dueSoon: t.dueSoon,
    doneThisWeek: t.doneThisWeek,
    byColumn: board.columns.map((c) => ({ columnId: c._id, name: c.name, color: c.color, count: columnCounts.get(String(c._id)) ?? 0 })),
    byPriority: PRIORITIES.map((priority) => ({ priority, count: priorityCounts.get(priority) ?? 0 })),
    workload: board.members
      .map((m) => ({ user: publicUser(m.user), open: load.get(String(m.user._id))?.open ?? 0, done: load.get(String(m.user._id))?.done ?? 0 }))
      .sort((a, b) => b.open - a.open),
    burndown,
  };
}

// Cached for 60 s per board; any task, column or member write clears `board:<id>:`.
export async function dashboard(req, res) {
  const { value, hit } = await cache.wrap(`${boardKey(req.board._id)}dashboard`, 60, () => compute(req.board));
  const status = hit ? 'HIT' : 'MISS';
  res.set('X-Cache', status).json({ ...value, cache: { status, ...cache.stats() } });
}
