import cron from 'node-cron';
import { env } from '../config/env.js';
import { Task } from '../models/Task.js';
import { queueMail } from '../services/mailer.js';
import { startWorkers } from './workers/index.js';
import { notify } from '../services/notify.js';

const WHEN = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

// Reminds about the given tasks: a notification now, and an email put on the mail queue (cron only
// enqueues; the mail worker sends, with retries). A task is "claimed" with an atomic update first,
// so a second run (or a second server) cannot send the same reminder twice.
async function remind(tasks, type, flag, now, line) {
  let notifications = 0;
  for (const task of tasks) {
    const claimed = await Task.updateOne({ _id: task._id, [`reminders.${flag}`]: null }, { $set: { [`reminders.${flag}`]: now } });
    if (!claimed.modifiedCount) continue;
    for (const user of task.assignees) {
      await notify({ user: user._id, type, task, board: task.board._id, actor: null });
      notifications += 1;
      await queueMail({
        to: user.email,
        subject: `${task.board.key}-${task.number}: ${line.subject(task)}`,
        text: `Hi ${user.name.split(' ')[0]}, ${line.body(task)} Open TaskFlow to take a look.`,
      }).catch((err) => console.error('[cron] could not queue mail:', err.message));
    }
  }
  return notifications;
}

const populateForReminder = (q) =>
  q.populate([
    { path: 'assignees', select: 'name email' },
    { path: 'board', select: 'name key' },
  ]);

// Tasks due within the next 24 hours that are not done: one due_soon notification and email per assignee.
export async function remindDueSoon(now = new Date()) {
  const tasks = await populateForReminder(
    Task.find({
      completedAt: null,
      'assignees.0': { $exists: true },
      due: { $gt: now, $lte: new Date(now.getTime() + 24 * 3600 * 1000) },
      'reminders.dueSoonAt': null,
    }),
  );
  const notifications = await remind(tasks, 'due_soon', 'dueSoonAt', now, {
    subject: (t) => `due soon: ${t.title}`,
    body: (t) => `"${t.title}" on ${t.board.name} is due ${WHEN.format(t.due)}.`,
  });
  return { tasks: tasks.length, notifications };
}

// Tasks past their due date that are still open: one overdue notification and email per assignee.
export async function remindOverdue(now = new Date()) {
  const tasks = await populateForReminder(
    Task.find({ completedAt: null, 'assignees.0': { $exists: true }, due: { $lt: now }, 'reminders.overdueAt': null }),
  );
  const notifications = await remind(tasks, 'overdue', 'overdueAt', now, {
    subject: (t) => `overdue: ${t.title}`,
    body: (t) => `"${t.title}" on ${t.board.name} was due ${WHEN.format(t.due)} and is still open.`,
  });
  return { tasks: tasks.length, notifications };
}

// Called once at boot (index.js). Starts the in-process job workers, then the schedules.
// ENABLE_CRON=false therefore also turns background processing off on that instance.
export function startCron() {
  if (!env.enableCron || env.isTest) return;
  startWorkers();
  cron.schedule('*/15 * * * *', () => remindDueSoon().catch((e) => console.error('[cron] due soon', e.message)), { timezone: 'Asia/Kolkata' });
  cron.schedule('0 9 * * *', () => remindOverdue().catch((e) => console.error('[cron] overdue', e.message)), { timezone: 'Asia/Kolkata' });
  console.log('[cron] TaskFlow reminders: due soon every 15 minutes, overdue daily at 09:00 IST');
}
