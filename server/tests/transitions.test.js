import { jest } from '@jest/globals';
import { Transition } from '../src/models/Transition.js';
import { Task } from '../src/models/Task.js';
import { Board } from '../src/models/Board.js';
import { events } from '../src/services/events.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
let aarav;
let url;
beforeAll(async () => {
  ({ app, data } = await boot());
  aarav = await agentFor(app, 'aarav@taskflow.app');
  url = `/api/boards/${data.fest._id}`;
});
afterAll(shutdown);
afterEach(() => events._reset());

const col = (name) => data.fest.columns.find((c) => c.name === name)._id;
const rows = (task) => Transition.find({ task: task._id }).sort({ at: 1, _id: 1 });

describe('flow ledger', () => {
  test('creating a task writes a row with no fromCol, in the right column, by the actor', async () => {
    const res = await aarav.post(`${url}/tasks`).send({ title: 'Ledger create', column: String(col('To do')) });
    const [row, ...rest] = await rows(res.body.task);
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({ fromCol: null });
    expect(String(row.toCol)).toBe(String(col('To do')));
    expect(String(row.board)).toBe(String(data.fest._id));
    expect(String(row.actor)).toBe(String(data.aarav._id));
  });

  test('moveTask writes one row per column change, and none for a reorder inside a column', async () => {
    const task = (await aarav.post(`${url}/tasks`).send({ title: 'Ledger move', column: String(col('To do')) })).body.task;
    await aarav.post(`${url}/tasks/${task._id}/move`).send({ column: String(col('In progress')), order: 10 });
    await aarav.post(`${url}/tasks/${task._id}/move`).send({ column: String(col('In progress')), order: 20 }); // reorder only
    await aarav.post(`${url}/tasks/${task._id}/move`).send({ column: String(col('Review')), order: 10 });
    const list = await rows(task);
    expect(list.map((r) => [r.fromCol && String(r.fromCol), r.toCol && String(r.toCol)])).toEqual([
      [null, String(col('To do'))],
      [String(col('To do')), String(col('In progress'))],
      [String(col('In progress')), String(col('Review'))],
    ]);
  });

  test('a move into Done is stamped with the same instant as completedAt', async () => {
    const task = (await aarav.post(`${url}/tasks`).send({ title: 'Ledger done' })).body.task;
    await aarav.post(`${url}/tasks/${task._id}/move`).send({ column: String(col('Done')), order: 5 });
    const last = (await rows(task)).at(-1);
    const stored = await Task.findById(task._id);
    expect(last.at.getTime()).toBe(stored.completedAt.getTime());
  });

  test('deleting a task writes a row with no toCol, and the history outlives the task', async () => {
    const task = (await aarav.post(`${url}/tasks`).send({ title: 'Ledger delete', column: String(col('Review')) })).body.task;
    expect((await aarav.delete(`${url}/tasks/${task._id}`)).status).toBe(204);
    expect(await Task.exists({ _id: task._id })).toBeNull();
    const last = (await rows(task)).at(-1);
    expect(last.toCol).toBeNull();
    expect(String(last.fromCol)).toBe(String(col('Review')));
    expect(await Transition.countDocuments({ task: task._id })).toBe(2);
  });

  test('is indexed by board and time, and deleting a board clears its rows', async () => {
    expect(Transition.schema.indexes().some(([keys]) => keys.board === 1 && keys.at === 1)).toBe(true);
    const made = await aarav.post('/api/boards').send({ name: 'Scratch board' });
    const id = made.body.board._id;
    const col0 = made.body.board.columns[0]._id;
    await aarav.post(`/api/boards/${id}/tasks`).send({ title: 'x', column: col0 });
    expect(await Transition.countDocuments({ board: id })).toBe(1);
    expect((await aarav.delete(`/api/boards/${id}`)).status).toBe(204);
    expect(await Transition.countDocuments({ board: id })).toBe(0);
    expect(await Board.exists({ _id: id })).toBeNull();
  });
});

describe('events bus', () => {
  test('controllers emit created, moved and deleted with the payload and depth 0', async () => {
    const seen = [];
    for (const type of ['task:created', 'task:moved', 'task:deleted']) events.on(type, (payload, depth) => seen.push({ type, payload, depth }));
    const task = (await aarav.post(`${url}/tasks`).send({ title: 'Bus', column: String(col('To do')) })).body.task;
    await aarav.post(`${url}/tasks/${task._id}/move`).send({ column: String(col('Review')), order: 1 });
    await aarav.delete(`${url}/tasks/${task._id}`);
    await new Promise((r) => setImmediate(r));
    expect(seen.map((s) => s.type)).toEqual(['task:created', 'task:moved', 'task:deleted']);
    expect(seen.every((s) => s.depth === 0)).toBe(true);
    expect(String(seen[1].payload.fromCol)).toBe(String(col('To do')));
    expect(String(seen[1].payload.toCol)).toBe(String(col('Review')));
    expect(seen[1].payload.task.title).toBe('Bus');
  });

  test('emit passes an explicit depth to listeners', async () => {
    const got = [];
    events.on('x', (p, depth) => got.push([p, depth]));
    events.emit('x', { a: 1 }, 1);
    events.emit('x', { a: 2 });
    await new Promise((r) => setImmediate(r));
    expect(got).toEqual([[{ a: 1 }, 1], [{ a: 2 }, 0]]);
  });

  test('a throwing listener does not break the request', async () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    events.on('task:created', () => {
      throw new Error('boom');
    });
    events.on('task:created', async () => {
      throw new Error('async boom');
    });
    const res = await aarav.post(`${url}/tasks`).send({ title: 'Survives listeners' });
    expect(res.status).toBe(201);
    await new Promise((r) => setImmediate(r));
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });
});

describe('new fields', () => {
  test('tasks start with an empty blockedBy and users with twoFactorEnabled false', async () => {
    const res = await aarav.post(`${url}/tasks`).send({ title: 'Fields' });
    expect(res.body.task.blockedBy).toEqual([]);
    const me = await aarav.get('/api/auth/me');
    expect(me.body.user.twoFactorEnabled).toBe(false);
  });
});
