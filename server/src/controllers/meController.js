import { Board } from '../models/Board.js';
import { Task } from '../models/Task.js';
import { Activity } from '../models/Activity.js';
import { Notification } from '../models/Notification.js';
import { notFound } from '../utils/AppError.js';
import { populateNotification } from '../services/notify.js';
import { TASK_POPULATE } from './taskController.js';

// Open tasks assigned to me across the boards I belong to, soonest due first (no due date last).
export async function myTasks(req, res) {
  const boards = await Board.find({ 'members.user': req.user._id }).select('_id');
  const tasks = await Task.find({ board: { $in: boards.map((b) => b._id) }, assignees: req.user._id, completedAt: null })
    .populate([...TASK_POPULATE, { path: 'board', select: 'name key color' }])
    .limit(200);
  const dueAt = (t) => t.due?.getTime() ?? Infinity;
  tasks.sort((a, b) => dueAt(a) - dueAt(b) || a.number - b.number);
  res.json({ tasks });
}

export async function boardActivity(req, res) {
  const activity = await Activity.find({ board: req.board._id })
    .sort({ createdAt: -1 })
    .limit(req.query.limit)
    .populate([{ path: 'actor', select: 'name email hue' }]);
  res.json({ activity });
}

export async function listNotifications(req, res) {
  const [notifications, unread] = await Promise.all([
    populateNotification(Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(req.query.limit)),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ]);
  res.json({ notifications, unread });
}

// Own notifications only: someone else's id behaves exactly like a missing one.
export async function markRead(req, res) {
  const notification = await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { read: true }, { returnDocument: 'after' });
  if (!notification) throw notFound('Notification');
  await populateNotification(notification);
  res.json({ notification });
}

export async function markAllRead(req, res) {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
}
