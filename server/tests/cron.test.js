import { Task } from '../src/models/Task.js';
import { Notification } from '../src/models/Notification.js';
import { sentLog } from '../src/services/mailer.js';
import { queues } from '../src/services/queue.js';
import { startWorkers } from '../src/jobs/workers/index.js';
import { remindDueSoon, remindOverdue } from '../src/jobs/cron.js';
import { boot, shutdown } from './setup.js';

let data;
beforeAll(async () => ({ data } = await boot()));
afterAll(shutdown);

const HOUR = 3600 * 1000;
const mailQueue = async () => (await queues.snapshot()).find((q) => q.name === 'mail');

describe('reminder cron jobs', () => {
  test('remindDueSoon notifies each assignee once, and not again on a second run', async () => {
    const now = new Date();
    const task = await Task.create({
      board: data.fest._id,
      column: data.fest.columns[1]._id,
      order: 99999,
      number: 99,
      title: 'Confirm stage lights',
      assignees: [data.kabir._id, data.meera._id],
      due: new Date(now.getTime() + 5 * HOUR),
      createdBy: data.aarav._id,
    });
    const farAway = await Task.create({ board: data.fest._id, column: data.fest.columns[1]._id, order: 99998, number: 98, title: 'Far away', assignees: [data.kabir._id], due: new Date(now.getTime() + 72 * HOUR), createdBy: data.aarav._id });
    const doneTask = await Task.create({ board: data.fest._id, column: data.fest.columns[4]._id, order: 99997, number: 97, title: 'Already done', assignees: [data.kabir._id], due: new Date(now.getTime() + 3 * HOUR), completedAt: now, createdBy: data.aarav._id });
    const mailsBefore = sentLog.length;
    const queuedBefore = (await mailQueue()).counts.waiting;

    const first = await remindDueSoon(now);
    const mine = { task: task._id, type: 'due_soon' };
    expect(await Notification.countDocuments(mine)).toBe(2);
    expect(await Notification.countDocuments({ task: { $in: [farAway._id, doneTask._id] } })).toBe(0);
    expect(first.notifications).toBeGreaterThanOrEqual(2);
    // Cron only ENQUEUES: one mail job per notification, and nothing has been sent yet (no worker is running).
    expect((await mailQueue()).counts.waiting - queuedBefore).toBe(first.notifications);
    expect(sentLog.length).toBe(mailsBefore);
    // Once the mail worker runs, the queued jobs are delivered.
    startWorkers();
    await queues.idle();
    expect(sentLog.length - mailsBefore).toBe(first.notifications);
    expect(sentLog.at(-1).subject).toMatch(/FEST-\d+: due soon/);
    expect((await Task.findById(task._id)).reminders.dueSoonAt).not.toBeNull();

    const second = await remindDueSoon(now);
    expect(second.notifications).toBe(0);
    expect(await Notification.countDocuments(mine)).toBe(2);
  });

  test('changing the due date earns a fresh reminder', async () => {
    const task = await Task.findOne({ title: 'Confirm stage lights' });
    task.due = new Date(Date.now() + 2 * HOUR);
    task.reminders = { dueSoonAt: null, overdueAt: null };
    await task.save();
    await remindDueSoon();
    expect(await Notification.countDocuments({ task: task._id, type: 'due_soon' })).toBe(4);
  });

  test('remindOverdue notifies once per overdue open task', async () => {
    const first = await remindOverdue();
    expect(first.tasks).toBeGreaterThanOrEqual(3); // the three overdue tasks in the seed
    const stored = await Notification.countDocuments({ type: 'overdue', actor: null });
    expect(stored).toBeGreaterThanOrEqual(3);
    const second = await remindOverdue();
    expect(second).toEqual({ tasks: 0, notifications: 0 });
    expect(await Notification.countDocuments({ type: 'overdue', actor: null })).toBe(stored);
  });
});
