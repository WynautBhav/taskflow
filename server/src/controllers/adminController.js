import { User } from '../models/User.js';
import { Board } from '../models/Board.js';
import { Task } from '../models/Task.js';
import { AppError, notFound } from '../utils/AppError.js';
import { cache } from '../services/cache.js';
import { DAY_MS } from '../utils/time.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Cached under `admin:stats`; board, task and role writes clear every `admin:` key.
export async function stats(_req, res) {
  const { value, hit } = await cache.wrap('admin:stats', 60, async () => {
    const since = new Date(Date.now() - 30 * DAY_MS);
    const weekAgo = new Date(Date.now() - 7 * DAY_MS);
    const [users, boards, tasks, open, doneThisWeek, signups] = await Promise.all([
      User.countDocuments(),
      Board.countDocuments(),
      Task.countDocuments(),
      Task.countDocuments({ completedAt: null }),
      Task.countDocuments({ completedAt: { $gte: weekAgo } }),
      User.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+05:30' } }, n: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);
    return { users, boards, tasks, open, doneThisWeek, signups: signups.map((s) => ({ day: s._id, n: s.n })) };
  });
  const status = hit ? 'HIT' : 'MISS';
  res.set('X-Cache', status).json({ ...value, cache: { status, ...cache.stats() } });
}

export async function listUsers(req, res) {
  const { q, page, limit } = req.query;
  const filter = q ? { $or: [{ name: { $regex: escapeRegex(q), $options: 'i' } }, { email: { $regex: escapeRegex(q), $options: 'i' } }] } : {};
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  const boardCounts = await Board.aggregate([
    { $unwind: '$members' },
    { $match: { 'members.user': { $in: users.map((u) => u._id) } } },
    { $group: { _id: '$members.user', n: { $sum: 1 } } },
  ]);
  const byUser = Object.fromEntries(boardCounts.map((b) => [String(b._id), b.n]));
  res.json({
    users: users.map((u) => ({ ...u.toJSON(), boards: byUser[String(u._id)] ?? 0, lastActiveAt: u.lastActiveAt })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function setRole(req, res) {
  if (String(req.params.id) === String(req.user._id)) throw new AppError(400, 'You cannot change your own role');
  const user = await User.findById(req.params.id);
  if (!user) throw notFound('User');
  user.role = req.body.role;
  await user.save();
  await cache.invalidate('admin:');
  res.json({ user });
}

// Every board with member and task counts. The invite code is not included.
export async function listBoards(_req, res) {
  const [boards, counts] = await Promise.all([
    Board.find().sort({ createdAt: -1 }).limit(100).select('name key color members').lean(),
    Task.aggregate([{ $group: { _id: '$board', n: { $sum: 1 } } }]),
  ]);
  const taskCounts = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({
    boards: boards.map((b) => ({ _id: b._id, name: b.name, key: b.key, color: b.color, members: b.members.length, taskCount: taskCounts.get(String(b._id)) ?? 0 })),
  });
}
