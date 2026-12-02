import path from 'node:path';
import { Board } from '../models/Board.js';
import { Task } from '../models/Task.js';
import { Comment } from '../models/Comment.js';
import { Activity } from '../models/Activity.js';
import { Notification } from '../models/Notification.js';
import { AppError, notFound } from '../utils/AppError.js';
import { DAY_MS, istDayStart } from '../utils/time.js';
import { invalidateBoard } from '../services/cache.js';
import { emitToBoard } from '../sockets/index.js';
import { notify } from '../services/notify.js';
import { recordActivity } from '../services/activity.js';
import { recordTransition } from '../services/events.js';
import { ALLOWED_MIME, sniffMatches } from '../middleware/upload.js';
import { cloudinaryEnabled } from '../config/cloudinary.js';
import { destroyFiles, uploadToCloudinary } from '../services/files.js';

const USER_FIELDS = 'name email hue';
export const TASK_POPULATE = [
  { path: 'assignees', select: USER_FIELDS },
  { path: 'createdBy', select: USER_FIELDS },
];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const idOf = (ref) => String(ref._id ?? ref);

// IDOR guard: a task is only ever loaded together with the board in the URL.
async function loadTask(req) {
  const task = await Task.findOne({ _id: req.params.taskId, board: req.board._id });
  if (!task) throw notFound('Task');
  return task;
}

const memberName = (board, userId) => board.members.find((m) => idOf(m.user) === String(userId))?.user?.name ?? 'Someone';

// Assignees must belong to the board. Returns the de-duplicated id list.
function checkAssignees(board, ids) {
  const unique = [...new Set(ids)];
  const members = new Set(board.members.map((m) => idOf(m.user)));
  if (unique.some((id) => !members.has(id))) {
    throw new AppError(400, 'Assignees must be members of this board', { assignees: 'Assignees must be members of this board' });
  }
  return unique;
}

const columnOf = (board, columnId) => {
  const column = board.columns.id(columnId);
  if (!column) throw new AppError(400, 'That column is not on this board', { column: 'That column is not on this board' });
  return column;
};

const broadcast = (board, event, task, actor) => emitToBoard(board._id, event, { task, actorId: String(actor._id) });

export async function listTasks(req, res) {
  const { q, assignee, priority, label, column, due, page, limit } = req.query;
  const filter = { board: req.board._id };
  if (q) {
    const re = { $regex: escapeRegex(q), $options: 'i' };
    filter.$or = [{ title: re }, { description: re }];
  }
  if (assignee) filter.assignees = assignee;
  if (priority) filter.priority = priority;
  if (label) filter.labels = label;
  if (column) filter.column = column;
  if (due) {
    const now = new Date();
    const today = istDayStart(now);
    filter.completedAt = null;
    if (due === 'overdue') filter.due = { $lt: now };
    else if (due === 'today') filter.due = { $gte: today, $lt: new Date(today.getTime() + DAY_MS) };
    else filter.due = { $gte: today, $lt: new Date(today.getTime() + 7 * DAY_MS) };
  }
  // Sorted by the column's position on the board, then by order inside the column.
  const position = new Map(req.board.columns.map((c, i) => [String(c._id), i]));
  const all = await Task.find(filter).populate(TASK_POPULATE).sort({ order: 1 });
  all.sort((a, b) => (position.get(String(a.column)) ?? 99) - (position.get(String(b.column)) ?? 99) || a.order - b.order || a.number - b.number); // number breaks ties from simultaneous creates
  const tasks = all.slice((page - 1) * limit, page * limit);
  res.json({ tasks, page, pages: Math.max(1, Math.ceil(all.length / limit)), total: all.length });
}

export async function createTask(req, res) {
  const { board, user } = req;
  const { title, description = '', column, assignees = [], due = null, priority = 'medium', labels = [] } = req.body;
  const col = column ? columnOf(board, column) : (board.columns.find((c) => !c.isDone) ?? board.columns[0]);
  const assigneeIds = checkAssignees(board, assignees);

  // Atomic per-board counter: two simultaneous creates never share a task number.
  const now = new Date(); // one instant for completedAt and the ledger row, so cycle times line up
  const before = await Board.findOneAndUpdate({ _id: board._id }, { $inc: { nextNumber: 1 } }, { returnDocument: 'before' }).select('nextNumber');
  const last = await Task.findOne({ board: board._id, column: col._id }).sort({ order: -1 }).select('order');

  const task = await Task.create({
    board: board._id,
    column: col._id,
    order: (last?.order ?? 0) + 1024,
    number: before.nextNumber,
    title,
    description,
    assignees: assigneeIds,
    due,
    priority,
    labels,
    createdBy: user._id,
    completedAt: col.isDone ? now : null,
  });
  await task.populate(TASK_POPULATE);
  await invalidateBoard(board._id);
  await Promise.all(assigneeIds.map((id) => notify({ user: id, type: 'assigned', task, board, actor: user })));
  await recordActivity({ board, actor: user, verb: 'created', task, meta: { column: col.name } });
  await recordTransition({ type: 'task:created', board, task, toCol: col._id, actor: user, at: now });
  broadcast(board, 'task:created', task, user);
  res.status(201).json({ task });
}

export async function getTask(req, res) {
  const task = await loadTask(req);
  const [comments, activity] = await Promise.all([
    Comment.find({ task: task._id }).sort({ createdAt: 1 }).populate([{ path: 'author', select: USER_FIELDS }]),
    Activity.find({ board: req.board._id, 'task._id': task._id }).sort({ createdAt: -1 }).limit(30).populate([{ path: 'actor', select: USER_FIELDS }]),
  ]);
  await task.populate(TASK_POPULATE);
  res.json({ task, comments, activity });
}

export async function updateTask(req, res) {
  const { board, user } = req;
  const task = await loadTask(req);
  const { assignees, checklist, due, ...plain } = req.body;
  const fields = Object.keys(plain);

  Object.assign(task, plain);
  if (checklist) {
    task.checklist = checklist.map((item) => ({ ...(item._id ? { _id: item._id } : {}), text: item.text, done: item.done }));
    fields.push('checklist');
  }
  if (due !== undefined) {
    if ((due?.getTime() ?? null) !== (task.due?.getTime() ?? null)) {
      task.due = due;
      // A new due date earns new reminders.
      task.reminders = { dueSoonAt: null, overdueAt: null };
      fields.push('due');
    }
  }
  let added = [];
  if (assignees) {
    const ids = checkAssignees(board, assignees);
    const had = new Set(task.assignees.map(String));
    added = ids.filter((id) => !had.has(id));
    task.assignees = ids;
  }
  await task.save();
  await task.populate(TASK_POPULATE);
  await invalidateBoard(board._id);

  await Promise.all(added.map((id) => notify({ user: id, type: 'assigned', task, board, actor: user })));
  if (added.length) await recordActivity({ board, actor: user, verb: 'assigned', task, meta: { users: added.map((id) => memberName(board, id)) } });
  if (fields.length) await recordActivity({ board, actor: user, verb: 'updated', task, meta: { fields } });
  broadcast(board, 'task:updated', task, user);
  res.json({ task });
}

export async function moveTask(req, res) {
  const { board, user } = req;
  const task = await loadTask(req);
  const target = columnOf(board, req.body.column);
  const from = board.columns.id(task.column);
  const columnChanged = String(task.column) !== String(target._id);
  const wasDone = Boolean(task.completedAt);
  const now = new Date();

  task.column = target._id;
  task.order = req.body.order;
  if (target.isDone && !wasDone) task.completedAt = now;
  else if (!target.isDone) task.completedAt = null;
  await task.save();
  await task.populate(TASK_POPULATE);
  await invalidateBoard(board._id);

  if (target.isDone && !wasDone) await recordActivity({ board, actor: user, verb: 'completed', task, meta: { from: from?.name, to: target.name } });
  else if (columnChanged) await recordActivity({ board, actor: user, verb: 'moved', task, meta: { from: from?.name, to: target.name } });
  // Only a change of column is a flow event; re-ordering inside a column is not.
  if (columnChanged) await recordTransition({ type: 'task:moved', board, task, fromCol: from?._id ?? null, toCol: target._id, actor: user, at: now });
  broadcast(board, 'task:moved', task, user);
  res.json({ task });
}

export async function deleteTask(req, res) {
  const { board, user } = req;
  const task = await Task.findOneAndDelete({ _id: req.params.taskId, board: board._id });
  if (!task) throw notFound('Task');
  await Promise.all([Comment.deleteMany({ task: task._id }), Notification.deleteMany({ task: task._id })]);
  destroyFiles(task.attachments.map((a) => a.publicId));
  await invalidateBoard(board._id);
  await recordActivity({ board, actor: user, verb: 'deleted', task });
  await recordTransition({ type: 'task:deleted', board, task, fromCol: task.column, actor: user });
  emitToBoard(board._id, 'task:deleted', { taskId: String(task._id), actorId: String(user._id) });
  res.status(204).end();
}

// "@aarav" mentions the board member whose handle is aarav. A handle is the first name when nobody else on the
// board shares it, otherwise the part of the email before "@" (same rule as client/src/lib/mentions.js).
// A shared first name ("@vaibhav") still reaches everyone with that first name.
const cleanHandle = (s = '') => s.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '');
const firstKey = (name = '') => cleanHandle(name.trim().split(/\s+/)[0]);
function findMentions(board, body) {
  const handles = new Set([...body.matchAll(/@([\p{L}\p{N}_]+)/gu)].map((m) => cleanHandle(m[1])));
  if (!handles.size) return [];
  const users = board.members.map((m) => m.user).filter(Boolean);
  const handleOf = (u) => {
    const first = firstKey(u.name);
    const shared = users.filter((o) => firstKey(o.name) === first).length > 1;
    return shared && u.email ? cleanHandle(u.email.split('@')[0]) : first;
  };
  const hit = new Set();
  for (const h of handles) {
    const exact = users.filter((u) => handleOf(u) === h);
    for (const u of exact.length ? exact : users.filter((u) => firstKey(u.name) === h)) hit.add(idOf(u));
  }
  return [...hit];
}

export async function addComment(req, res) {
  const { board, user } = req;
  const task = await loadTask(req);
  const mentions = findMentions(board, req.body.body);
  const comment = await Comment.create({ task: task._id, board: board._id, author: user._id, body: req.body.body, mentions });
  await comment.populate([{ path: 'author', select: USER_FIELDS }]);
  await Promise.all(mentions.map((id) => notify({ user: id, type: 'mentioned', task, board, actor: user })));
  await recordActivity({ board, actor: user, verb: 'commented', task });
  emitToBoard(board._id, 'comment:created', { taskId: String(task._id), comment });
  res.status(201).json({ comment });
}

export async function addAttachment(req, res) {
  const { board, user } = req;
  const task = await loadTask(req);
  if (!req.file) throw new AppError(400, 'Choose a file to upload');
  if (!sniffMatches(req.file.buffer, req.file.mimetype)) throw new AppError(415, 'That file is not really a JPG, PNG, WEBP or PDF');
  if (task.attachments.length >= 10) throw new AppError(409, 'A task can have at most 10 attachments');
  if (!cloudinaryEnabled) throw new AppError(503, 'File storage is not configured on this server');

  const result = await uploadToCloudinary(req.file.buffer, ALLOWED_MIME[req.file.mimetype], board._id);
  const name = path.basename(req.file.originalname).replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'file';
  task.attachments.push({ url: result.secure_url, publicId: result.public_id, name, size: req.file.size, type: req.file.mimetype });
  await task.save();
  await task.populate(TASK_POPULATE);
  await invalidateBoard(board._id);
  broadcast(board, 'task:updated', task, user);
  res.json({ task });
}

export async function deleteAttachment(req, res) {
  const { board, user } = req;
  const task = await loadTask(req);
  const attachment = task.attachments.id(req.params.attachmentId);
  if (!attachment) throw notFound('Attachment');
  destroyFiles([attachment.publicId]);
  attachment.deleteOne();
  await task.save();
  await task.populate(TASK_POPULATE);
  await invalidateBoard(board._id);
  broadcast(board, 'task:updated', task, user);
  res.json({ task });
}
