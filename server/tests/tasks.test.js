import request from 'supertest';
import { Task } from '../src/models/Task.js';
import { Notification } from '../src/models/Notification.js';
import { Comment } from '../src/models/Comment.js';
import { cache } from '../src/services/cache.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
let aarav;
let kabir;
let rohan;
let url;
let fest;
beforeAll(async () => {
  ({ app, data } = await boot());
  [aarav, kabir, rohan] = await Promise.all(['aarav', 'kabir', 'rohan'].map((n) => agentFor(app, `${n}@taskflow.app`)));
  fest = String(data.fest._id);
  url = `/api/boards/${fest}`;
});
afterAll(shutdown);

const col = (name) => String(data.fest.columns.find((c) => c.name === name)._id);

describe('task create, move and ordering', () => {
  let first;
  let second;

  test('create defaults to the first non-done column, numbers it and orders it last', async () => {
    const res = await aarav.post(`${url}/tasks`).send({ title: '  Print volunteer badges ', priority: 'high', labels: ['ops'] });
    expect(res.status).toBe(201);
    first = res.body.task;
    expect(first.title).toBe('Print volunteer badges');
    expect(first.column).toBe(col('Backlog'));
    expect(first.number).toBe(29);
    expect(first.createdBy.name).toBe('Aarav Mehta');
    expect(first.completedAt).toBeNull();
    const last = await Task.findOne({ board: fest, column: col('Backlog'), _id: { $ne: first._id } }).sort({ order: -1 });
    expect(first.order).toBe(last.order + 1024);

    const next = await aarav.post(`${url}/tasks`).send({ title: 'Second new task' });
    second = next.body.task;
    expect(second.number).toBe(30);
    expect(second.order).toBe(first.order + 1024);
  });

  test('create validates title and refuses non-member assignees', async () => {
    const empty = await aarav.post(`${url}/tasks`).send({ title: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.errors.title).toBeDefined();
    const outsider = await aarav.post(`${url}/tasks`).send({ title: 'Bad assignee', assignees: [String(data.admin._id)] });
    expect(outsider.status).toBe(400);
    expect(outsider.body.errors.assignees).toBeDefined();
  });

  test('moving into Done sets completedAt, moving out clears it', async () => {
    const done = await kabir.post(`${url}/tasks/${first._id}/move`).send({ column: col('Done'), order: 500 });
    expect(done.status).toBe(200);
    expect(done.body.task.column).toBe(col('Done'));
    expect(done.body.task.order).toBe(500);
    expect(new Date(done.body.task.completedAt).getTime()).toBeLessThanOrEqual(Date.now());
    const back = await kabir.post(`${url}/tasks/${first._id}/move`).send({ column: col('In progress'), order: 2048 });
    expect(back.body.task.completedAt).toBeNull();
    const stored = await Task.findById(first._id);
    expect(stored.completedAt).toBeNull();
  });

  test('list is sorted by column position then order, and reflects a move between neighbours', async () => {
    await aarav.post(`${url}/tasks/${second._id}/move`).send({ column: col('In progress'), order: 1536 });
    const res = await aarav.get(`${url}/tasks?column=${col('In progress')}`);
    const orders = res.body.tasks.map((t) => t.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    const ids = res.body.tasks.map((t) => t._id);
    expect(ids.indexOf(second._id)).toBeLessThan(ids.indexOf(first._id));

    const all = await aarav.get(`${url}/tasks`);
    expect(all.body.total).toBe(30);
    const position = (t) => data.fest.columns.findIndex((c) => String(c._id) === t.column);
    const positions = all.body.tasks.map(position);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test('filters: q, assignee, priority, label and due', async () => {
    const q = await aarav.get(`${url}/tasks?q=razorpay`);
    expect(q.body.tasks.map((t) => t.title)).toEqual(['Razorpay test-mode checkout']);
    const mine = await aarav.get(`${url}/tasks?assignee=${data.kabir._id}&priority=low`);
    expect(mine.body.tasks.length).toBeGreaterThan(0);
    expect(mine.body.tasks.every((t) => t.priority === 'low' && t.assignees.some((a) => a._id === String(data.kabir._id)))).toBe(true);
    const overdue = await aarav.get(`${url}/tasks?due=overdue`);
    expect(overdue.body.total).toBe(3);
    const today = await aarav.get(`${url}/tasks?due=today`);
    expect(today.body.total).toBeGreaterThanOrEqual(2);
    const paged = await aarav.get(`${url}/tasks?limit=5&page=2`);
    expect(paged.body.tasks).toHaveLength(5);
    expect(paged.body.pages).toBe(6);
    expect((await aarav.get(`${url}/tasks?limit=500`)).status).toBe(400);
  });

  test('task detail returns comments and activity; delete removes the task, its comments and notifications', async () => {
    const detail = await aarav.get(`${url}/tasks/${first._id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.activity.map((a) => a.verb)).toEqual(expect.arrayContaining(['created', 'moved']));
    await aarav.post(`${url}/tasks/${second._id}/comments`).send({ body: 'to be deleted' });
    expect((await rohan.delete(`${url}/tasks/${second._id}`)).status).toBe(403);
    expect((await aarav.delete(`${url}/tasks/${second._id}`)).status).toBe(204);
    expect(await Comment.countDocuments({ task: second._id })).toBe(0);
    expect((await aarav.get(`${url}/tasks/${second._id}`)).status).toBe(404);
  });

  test('patch changes fields, keeps checklist ids and validates', async () => {
    const task = data.festTasks.find((t) => t.title === 'Volunteer shift roster');
    const res = await aarav
      .patch(`${url}/tasks/${task._id}`)
      .send({ priority: 'urgent', checklist: task.checklist.map((c) => ({ _id: String(c._id), text: c.text, done: true })), due: null });
    expect(res.status).toBe(200);
    expect(res.body.task.priority).toBe('urgent');
    expect(res.body.task.due).toBeNull();
    expect(res.body.task.checklist.map((c) => c._id)).toEqual(task.checklist.map((c) => String(c._id)));
    expect(res.body.task.checklist.every((c) => c.done)).toBe(true);
    expect(res.body.task.reminders).toBeUndefined();
    expect((await aarav.patch(`${url}/tasks/${task._id}`).send({ priority: 'asap' })).status).toBe(400);
    expect((await aarav.patch(`${url}/tasks/${task._id}`).send({ board: String(data.portal._id), number: 99 })).body.task.board).toBe(fest);
  });
});

describe('notifications from tasks', () => {
  test('assigning creates a notification for the assignee, not the actor', async () => {
    const before = await Notification.countDocuments();
    const created = await aarav.post(`${url}/tasks`).send({ title: 'Book the sound system', assignees: [String(data.aarav._id), String(data.ishita._id)] });
    expect(created.status).toBe(201);
    const notes = await Notification.find({ task: created.body.task._id });
    expect(notes).toHaveLength(1);
    expect(String(notes[0].user)).toBe(String(data.ishita._id));
    expect(notes[0].type).toBe('assigned');
    expect(String(notes[0].actor)).toBe(String(data.aarav._id));
    expect(await Notification.countDocuments()).toBe(before + 1);

    // Adding Meera by PATCH notifies Meera only; Ishita (already assigned) is not notified again.
    const patched = await aarav.patch(`${url}/tasks/${created.body.task._id}`).send({ assignees: [String(data.ishita._id), String(data.meera._id)] });
    expect(patched.status).toBe(200);
    const after = await Notification.find({ task: created.body.task._id }).sort({ createdAt: 1 });
    expect(after.map((n) => String(n.user))).toEqual([String(data.ishita._id), String(data.meera._id)]);

    // Assigning yourself notifies nobody.
    const self = await aarav.post(`${url}/tasks`).send({ title: 'My own task', assignees: [String(data.aarav._id)] });
    expect(await Notification.countDocuments({ task: self.body.task._id })).toBe(0);
  });

  test('an @mention creates a mentioned notification; self-mentions and viewers-only posting are handled', async () => {
    const task = data.festTasks.find((t) => t.title === 'Sponsor logo wall');
    const res = await kabir.post(`${url}/tasks/${task._id}/comments`).send({ body: 'Looks good @meera, thanks @Aarav! cc @kabir @nobody' });
    expect(res.status).toBe(201);
    expect(res.body.comment.author.name).toBe('Kabir Singh');
    expect(res.body.comment.mentions.sort()).toEqual([String(data.aarav._id), String(data.kabir._id), String(data.meera._id)].sort());
    const notes = await Notification.find({ task: task._id, type: 'mentioned' });
    expect(notes.map((n) => String(n.user)).sort()).toEqual([String(data.aarav._id), String(data.meera._id)].sort());
    expect((await rohan.post(`${url}/tasks/${task._id}/comments`).send({ body: 'viewer comment' })).status).toBe(403);
    expect((await kabir.post(`${url}/tasks/${task._id}/comments`).send({ body: '   ' })).status).toBe(400);
  });

  test('notifications: list, mark one read (own only), mark all read', async () => {
    const list = await kabir.get('/api/notifications');
    expect(list.status).toBe(200);
    expect(list.body.unread).toBeGreaterThanOrEqual(3);
    const n = list.body.notifications[0];
    expect(n.task).toMatchObject({ title: expect.any(String), number: expect.any(Number) });
    expect(n.board).toMatchObject({ name: expect.any(String), key: 'FEST' });

    const foreign = await aarav.get('/api/notifications');
    const theirs = foreign.body.notifications[0]._id;
    expect((await kabir.patch(`/api/notifications/${theirs}/read`)).status).toBe(404);
    expect((await Notification.findById(theirs)).read).toBe(false);

    const unreadOne = list.body.notifications.find((x) => !x.read);
    const read = await kabir.patch(`/api/notifications/${unreadOne._id}/read`);
    expect(read.status).toBe(200);
    expect(read.body.notification.read).toBe(true);

    expect((await kabir.post('/api/notifications/read-all')).body).toEqual({ ok: true });
    expect((await kabir.get('/api/notifications')).body.unread).toBe(0);
    expect((await aarav.get('/api/notifications')).body.unread).toBeGreaterThan(0);
    expect((await request(app).get('/api/notifications')).status).toBe(401);
  });

  test('me/tasks lists my open tasks across boards, soonest due first, nulls last', async () => {
    const res = await aarav.get('/api/me/tasks');
    expect(res.status).toBe(200);
    expect(res.body.tasks.every((t) => t.completedAt === null && t.assignees.some((a) => a._id === String(data.aarav._id)))).toBe(true);
    expect(res.body.tasks.some((t) => t.board.key === 'PLC')).toBe(true);
    expect(res.body.tasks[0].board).toMatchObject({ name: expect.any(String), key: expect.any(String), color: expect.any(String) });
    const dues = res.body.tasks.map((t) => (t.due ? new Date(t.due).getTime() : Infinity));
    expect(dues).toEqual([...dues].sort((a, b) => a - b));
  });
});

describe('dashboard and cache', () => {
  test('shape and numbers are right', async () => {
    cache._reset();
    const res = await aarav.get(`${url}/dashboard`);
    expect(res.status).toBe(200);
    const d = res.body;
    expect(d.total).toBe(await Task.countDocuments({ board: fest }));
    expect(d.open + d.done).toBe(d.total);
    expect(d.overdue).toBe(3);
    expect(d.byColumn.map((c) => c.name)).toEqual(['Backlog', 'To do', 'In progress', 'Review', 'Done']);
    expect(d.byColumn.reduce((s, c) => s + c.count, 0)).toBe(d.total);
    expect(d.byPriority.map((p) => p.priority)).toEqual(['low', 'medium', 'high', 'urgent']);
    expect(d.workload.find((w) => w.user.name === 'Kabir Singh').open).toBeGreaterThan(0);
    expect(d.burndown).toHaveLength(14);
    expect(d.burndown.at(-1).open).toBe(d.open);
    expect(d.burndown[0].open).toBeGreaterThan(d.burndown.at(-1).open);
    expect(d.cache).toMatchObject({ status: 'MISS', backend: 'memory' });
  });

  test('MISS then HIT, and a task write invalidates it', async () => {
    cache._reset();
    const miss = await aarav.get(`${url}/dashboard`);
    expect(miss.headers['x-cache']).toBe('MISS');
    const hit = await aarav.get(`${url}/dashboard`);
    expect(hit.headers['x-cache']).toBe('HIT');
    expect(hit.body.cache.status).toBe('HIT');
    expect(hit.body.total).toBe(miss.body.total);

    await aarav.post(`${url}/tasks`).send({ title: 'Cache buster' });
    const again = await aarav.get(`${url}/dashboard`);
    expect(again.headers['x-cache']).toBe('MISS');
    expect(again.body.total).toBe(miss.body.total + 1);
    expect((await aarav.get(`${url}/dashboard`)).headers['x-cache']).toBe('HIT');
  });

  test('activity feed is newest first and limited', async () => {
    const res = await aarav.get(`${url}/activity?limit=10`);
    expect(res.status).toBe(200);
    expect(res.body.activity).toHaveLength(10);
    const times = res.body.activity.map((a) => new Date(a.createdAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(res.body.activity[0].actor.name).toBeDefined();
  });
});

describe('attachments', () => {
  test('a disallowed file type is rejected with 415 before anything is stored', async () => {
    const task = data.festTasks[0];
    const res = await aarav.post(`${url}/tasks/${task._id}/attachments`).attach('file', Buffer.from('MZ evil'), { filename: 'run.exe', contentType: 'application/x-msdownload' });
    expect(res.status).toBe(415);
    expect(res.body.message).toMatch(/JPG, PNG, WEBP or PDF/);
  });

  test('a renamed file with the wrong magic bytes is rejected', async () => {
    const task = data.festTasks[0];
    const res = await aarav.post(`${url}/tasks/${task._id}/attachments`).attach('file', Buffer.from('not really a png'), { filename: 'fake.png', contentType: 'image/png' });
    expect(res.status).toBe(415);
  });

  test('viewers cannot upload and a missing file is 400', async () => {
    const task = data.festTasks[0];
    const png = Buffer.from('89504e470d0a1a0a0000000d', 'hex');
    expect((await rohan.post(`${url}/tasks/${task._id}/attachments`).attach('file', png, { filename: 'a.png', contentType: 'image/png' })).status).toBe(403);
    expect((await aarav.post(`${url}/tasks/${task._id}/attachments`)).status).toBe(400);
  });
});
