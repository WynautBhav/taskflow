import mongoose from 'mongoose';
import { Rule, RuleRun } from '../models/Rule.js';
import { Task } from '../models/Task.js';
import { Board } from '../models/Board.js';
import { Activity } from '../models/Activity.js';
import { Notification } from '../models/Notification.js';
import { env } from '../config/env.js';
import { events, recordTransition } from './events.js';
import { invalidateBoard } from './cache.js';
import { notify } from './notify.js';
import { recordActivity } from './activity.js';
import { emitToBoard } from '../sockets/index.js';

// The activity feed and the bell learn two new words here. They are added to the schemas at load time,
// next to the code that uses them, so the base models stay as the foundation shipped them.
Activity.schema.path('verb').enum('automated');
Notification.schema.path('type').enum('unblocked', 'automated');

const sid = (x) => String(x._id ?? x);
const TASK_POPULATE = [
  { path: 'assignees', select: 'name email hue' },
  { path: 'createdBy', select: 'name email hue' },
];
// A rule fires on what a person did (depth 0). What a rule does (depth 1) never fires another rule.
export const MAX_TRIGGER_DEPTH = 0;

// ---- idle tracking: lets tests (and a graceful shutdown) wait for listeners that run after a request ends
const inflight = new Set();
const track = (promise) => {
  inflight.add(promise);
  promise.then(
    () => inflight.delete(promise),
    () => inflight.delete(promise),
  );
  return promise;
};
export async function rulesIdle() {
  await new Promise((r) => setImmediate(r));
  while (inflight.size) await Promise.allSettled([...inflight]);
}

// ---- trigger matching
const sameLabel = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export function triggerMatches(trigger, kind, payload) {
  if (trigger.type === 'moved_to') return kind === 'moved' && payload.toCol && sid(payload.toCol) === sid(trigger.column);
  if (trigger.type === 'label_added') {
    const added = kind === 'created' ? (payload.task.labels ?? []) : kind === 'updated' ? (payload.added ?? []) : [];
    return added.some((l) => sameLabel(l, trigger.label));
  }
  return false; // due_within is time based: see sweepDueRules
}

// ---- actions. Each one is a single atomic write on the task, so a rule never overwrites an edit a person
// made a moment earlier, and each reports a short phrase for the activity feed (or nothing if it changed nothing).
async function applyAction(action, { board, task, depth }) {
  const id = task._id;
  const member = (userId) => board.members.find((m) => sid(m.user) === sid(userId));
  const nameOf = (userId) => member(userId)?.user?.name ?? 'someone';
  switch (action.type) {
    case 'assign': {
      if (!member(action.user)) return null;
      const changed = await Task.findOneAndUpdate({ _id: id, assignees: { $ne: action.user } }, { $addToSet: { assignees: action.user } });
      if (!changed) return null;
      await notify({ user: action.user, type: 'assigned', task: changed, board, actor: null });
      return { text: `assigned ${nameOf(action.user)}` };
    }
    case 'add_label': {
      const fresh = await Task.findById(id).select('labels');
      if (!fresh || fresh.labels.some((l) => sameLabel(l, action.label)) || fresh.labels.length >= 10) return null;
      const changed = await Task.findOneAndUpdate({ _id: id, labels: { $ne: action.label } }, { $addToSet: { labels: action.label } });
      return changed ? { text: `added #${action.label}` } : null;
    }
    case 'set_priority': {
      const changed = await Task.findOneAndUpdate({ _id: id, priority: { $ne: action.priority } }, { $set: { priority: action.priority } });
      return changed ? { text: `set priority to ${action.priority}` } : null;
    }
    case 'move': {
      const target = board.columns.id(action.column);
      const fresh = await Task.findById(id).select('column completedAt blockedBy');
      if (!target || !fresh || sid(fresh.column) === sid(target._id)) return null;
      if (fresh.blockedBy?.length) {
        const open = await Task.find({ _id: { $in: fresh.blockedBy }, completedAt: null }).select('number').sort({ number: 1 });
        if (open.length) return { text: `skipped move: blocked by ${open.map((b) => `${board.key}-${b.number}`).join(', ')}` };
      }
      const last = await Task.findOne({ board: board._id, column: target._id }).sort({ order: -1 }).select('order');
      const now = new Date();
      const completedAt = target.isDone ? (fresh.completedAt ?? now) : null;
      const moved = await Task.findOneAndUpdate(
        { _id: id, column: fresh.column },
        { $set: { column: target._id, order: (last?.order ?? 0) + 1024, completedAt } },
        { returnDocument: 'after' },
      );
      if (!moved) return null;
      // The same ledger row a person's drag writes (actor null = an automation), so the flow charts see it.
      await recordTransition({ type: 'task:moved', board, task: moved, fromCol: fresh.column, toCol: target._id, actor: null, at: now, depth });
      const count = target.wipLimit ? await Task.countDocuments({ board: board._id, column: target._id }) : 0;
      const over = target.wipLimit && count > target.wipLimit ? ` (over limit: ${count} of ${target.wipLimit})` : '';
      return { text: `moved to ${target.name}${over}`, moved: true };
    }
    case 'notify': {
      if (!member(action.user)) return null;
      await notify({ user: action.user, type: 'automated', task: { _id: id }, board, actor: null });
      return { text: `notified ${nameOf(action.user)}` };
    }
    default:
      return null;
  }
}

// Runs one rule on one task. `depth` is the depth the resulting events carry (always at least 1).
export async function runRule(rule, board, taskId, depth) {
  const task = await Task.findOne({ _id: taskId, board: board._id });
  if (!task) return false;
  const did = [];
  let moved = false;
  for (const action of rule.actions) {
    const result = await applyAction(action, { board, task, depth });
    if (result) {
      did.push(result.text);
      moved ||= Boolean(result.moved);
    }
  }
  if (!did.length) return false;
  const fresh = await Task.findById(taskId).populate(TASK_POPULATE);
  await Rule.updateOne({ _id: rule._id }, { $inc: { runCount: 1 }, $set: { lastRunAt: new Date() } });
  await invalidateBoard(board._id);
  await recordActivity({ board, actor: rule.createdBy, verb: 'automated', task: fresh, meta: { rule: rule.name || 'Untitled rule', did } });
  emitToBoard(board._id, moved ? 'task:moved' : 'task:updated', { task: fresh, actorId: 'automation' });
  emitToBoard(board._id, 'rule:fired', { ruleId: sid(rule), taskId: sid(fresh) });
  return true;
}

async function onTaskEvent(kind, payload, depth) {
  if (depth > MAX_TRIGGER_DEPTH) return; // loop guard: automations never chain into more automations
  const boardId = sid(payload.board);
  const rules = (await Rule.find({ board: boardId, enabled: true })).filter((r) => triggerMatches(r.trigger, kind, payload));
  if (!rules.length) return;
  const board = await Board.findById(boardId).populate([{ path: 'members.user', select: 'name email hue' }]);
  if (!board) return;
  for (const rule of rules) await runRule(rule, board, sid(payload.task), depth + 1);
}

// ---- "due within N days": the only time-based trigger. A task fires a rule once per due date.
export async function sweepDueRules(now = new Date()) {
  const rules = await Rule.find({ enabled: true, 'trigger.type': 'due_within' });
  let fired = 0;
  for (const rule of rules) {
    const until = new Date(now.getTime() + rule.trigger.days * 86_400_000);
    const tasks = await Task.find({ board: rule.board, completedAt: null, due: { $gte: now, $lte: until } }).select('_id due');
    if (!tasks.length) continue;
    const board = await Board.findById(rule.board).populate([{ path: 'members.user', select: 'name email hue' }]);
    if (!board) continue;
    for (const t of tasks) {
      try {
        await RuleRun.create({ rule: rule._id, task: t._id, key: t.due.getTime() }); // the unique index decides who runs it
      } catch (err) {
        if (err.code === 11000) continue;
        throw err;
      }
      if (await runRule(rule, board, t._id, 1)) fired += 1;
    }
  }
  return fired;
}

// ---- built-in rules: unblocking and clean-up of dependencies
// `cleared` means its last blocker was just deleted, so an empty list is the news, not a task that was never blocked.
async function notifyIfUnblocked(task, board, actor, { cleared = false } = {}) {
  if (task.completedAt || (!task.blockedBy?.length && !cleared)) return;
  const blockers = await Task.find({ _id: { $in: task.blockedBy } }).select('completedAt');
  if (blockers.some((b) => !b.completedAt)) return; // still waiting on something
  const people = task.assignees?.length ? task.assignees : [task.createdBy];
  await Promise.all(people.map((user) => notify({ user, type: 'unblocked', task, board, actor })));
}

async function onTaskMoved(payload) {
  const board = payload.board;
  const column = board.columns?.id ? board.columns.id(payload.toCol) : null;
  if (!column?.isDone) return;
  const waiting = await Task.find({ board: sid(board), blockedBy: payload.task._id, completedAt: null });
  for (const t of waiting) await notifyIfUnblocked(t, board, payload.actor);
}

async function onTaskDeleted(payload) {
  const boardId = sid(payload.board);
  const id = sid(payload.task);
  const affected = await Task.find({ board: boardId, blockedBy: id }).select('_id');
  if (!affected.length) return;
  await Task.updateMany({ board: boardId, blockedBy: id }, { $pull: { blockedBy: id } });
  await invalidateBoard(boardId);
  for (const { _id } of affected) {
    const t = await Task.findById(_id).populate(TASK_POPULATE);
    if (!t) continue;
    emitToBoard(boardId, 'task:updated', { task: t, actorId: 'automation' });
    await notifyIfUnblocked(t, payload.board, payload.actor, { cleared: true });
  }
}

// ---- wiring
let registered = false;
export function registerRules({ force = false } = {}) {
  if (registered && !force) return;
  registered = true;
  events.on('task:moved', (p, d) => track(onTaskEvent('moved', p, d)));
  events.on('task:created', (p, d) => track(onTaskEvent('created', p, d)));
  events.on('task:updated', (p, d) => track(onTaskEvent('updated', p, d)));
  events.on('task:moved', (p) => track(onTaskMoved(p)));
  events.on('task:deleted', (p) => track(onTaskDeleted(p)));
  if (!env.isTest) {
    const sweep = () => {
      if (mongoose.connection.readyState === 1) sweepDueRules().catch((err) => console.error('[rules] due sweep failed:', err.message));
    };
    setTimeout(sweep, 20_000).unref();
    setInterval(sweep, 10 * 60_000).unref();
  }
}

registerRules();
