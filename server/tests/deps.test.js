import { Notification } from '../src/models/Notification.js';
import { Task } from '../src/models/Task.js';
import { findCycle, topoSort, criticalPath } from '../src/services/graph.js';
import { rulesIdle } from '../src/services/rules.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
let aarav;
let kabir;
let rohan;
let ishita;
beforeAll(async () => {
  ({ app, data } = await boot());
  [aarav, kabir, rohan, ishita] = await Promise.all(['aarav', 'kabir', 'rohan', 'ishita'].map((n) => agentFor(app, `${n}@taskflow.app`)));
});
afterAll(shutdown);

const base = () => `/api/boards/${data.fest._id}`;
const col = (name) => String(data.fest.columns.find((c) => c.name === name)._id);
const make = async (title, extra = {}) => (await aarav.post(`${base()}/tasks`).send({ title, ...extra })).body.task;
const block = (task, ids, agent = aarav, boardId = data.fest._id) => agent.put(`/api/deps/${boardId}/tasks/${task._id}`).send({ blockedBy: ids.map((t) => t._id ?? t) });

describe('findCycle (pure)', () => {
  const deps = (obj) => new Map(Object.entries(obj));

  test('no loop gives null', () => {
    expect(findCycle(deps({ a: [], b: ['a'], c: ['b'] }), 'a', [])).toBeNull();
    expect(findCycle(deps({ a: [], b: ['a'], c: ['a'] }), 'c', ['b'])).toBeNull(); // a diamond is fine
  });

  test('a task cannot wait on itself', () => {
    expect(findCycle(deps({ a: [] }), 'a', ['a'])).toEqual(['a', 'a']);
  });

  test('reports the loop as a path that starts and ends on the task', () => {
    // b waits on a, c waits on b. Making a wait on c closes a -> c -> b -> a.
    expect(findCycle(deps({ a: [], b: ['a'], c: ['b'] }), 'a', ['c'])).toEqual(['a', 'c', 'b', 'a']);
  });

  test('terminates on a very long chain and on a graph that already loops elsewhere', () => {
    const n = 20000;
    const chain = new Map();
    for (let i = 0; i < n; i += 1) chain.set(`t${i}`, i ? [`t${i - 1}`] : []);
    const started = Date.now();
    const cycle = findCycle(chain, 't0', [`t${n - 1}`]);
    expect(cycle).toHaveLength(n + 1);
    expect(Date.now() - started).toBeLessThan(2000);
    // x and y already wait on each other (bad data): searching from z must not spin forever.
    expect(findCycle(deps({ x: ['y'], y: ['x'], z: [] }), 'z', ['x'])).toBeNull();
  });
});

describe('topoSort and criticalPath (pure)', () => {
  const node = (id, number, over = {}) => ({ id, number, done: false, weight: 1, ...over });

  test('blockers come first, ties by task number', () => {
    const nodes = [node('c', 3), node('a', 1), node('b', 2)];
    expect(topoSort(nodes, [{ from: 'a', to: 'c' }, { from: 'b', to: 'c' }])).toEqual(['a', 'b', 'c']);
  });

  test('critical path is the heaviest chain, not the one with most hops', () => {
    // a -> b -> c costs 1+1+1; a -> x costs 1+5.
    const nodes = [node('a', 1), node('b', 2), node('c', 3), node('x', 4, { weight: 5 })];
    const edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'a', to: 'x' }];
    const { path, days } = criticalPath(nodes, edges, topoSort(nodes, edges));
    expect(path).toEqual(['a', 'x']);
    expect(days).toBe(6);
  });

  test('finished tasks cost nothing and are left out of the path', () => {
    const nodes = [node('a', 1, { done: true }), node('b', 2), node('c', 3)];
    const edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }];
    expect(criticalPath(nodes, edges, topoSort(nodes, edges))).toEqual({ path: ['b', 'c'], days: 2 });
  });

  test('nothing left to do gives an empty path', () => {
    const nodes = [node('a', 1, { done: true })];
    expect(criticalPath(nodes, [], ['a'])).toEqual({ path: [], days: 0 });
  });
});

describe('PUT /api/deps/:boardId/tasks/:taskId', () => {
  test('stores blockers and returns the populated task', async () => {
    const [a, b] = [await make('Dep A'), await make('Dep B')];
    const res = await block(a, [b]);
    expect(res.status).toBe(200);
    expect(res.body.task.blockedBy).toEqual([b._id]);
    expect(res.body.task.assignees).toEqual(expect.any(Array));
    expect((await Task.findById(a._id)).blockedBy.map(String)).toEqual([b._id]);
    // and it is replaced, not appended
    expect((await block(a, [])).body.task.blockedBy).toEqual([]);
  });

  test('a loop answers 409 with the path of task ids', async () => {
    const [a, b, c] = [await make('Loop A'), await make('Loop B'), await make('Loop C')];
    expect((await block(a, [b])).status).toBe(200); // A waits on B
    expect((await block(b, [c])).status).toBe(200); // B waits on C
    const res = await block(c, [a]); // C waits on A: closes C -> A -> B -> C
    expect(res.status).toBe(409);
    expect(res.body.cycle).toEqual([c._id, a._id, b._id, c._id]);
    expect(res.body.message).toMatch(/loop/i);
    expect(res.body.message).toMatch(/FEST-\d+ → FEST-\d+/);
    expect((await Task.findById(c._id)).blockedBy).toHaveLength(0); // nothing was saved
  });

  test('a task cannot block itself', async () => {
    const a = await make('Self');
    const res = await block(a, [a]);
    expect(res.status).toBe(409);
    expect(res.body.cycle).toEqual([a._id, a._id]);
  });

  test('blockers must be on the same board', async () => {
    const a = await make('Same board only');
    const foreign = data.portalTasks[0];
    const res = await block(a, [foreign._id]);
    expect(res.status).toBe(400);
    expect(res.body.errors.blockedBy).toMatch(/this board/);
  });

  test('bad input is a 400', async () => {
    const a = await make('Bad input');
    expect((await aarav.put(`/api/deps/${data.fest._id}/tasks/${a._id}`).send({ blockedBy: 'nope' })).status).toBe(400);
    expect((await aarav.put(`/api/deps/${data.fest._id}/tasks/${a._id}`).send({ blockedBy: ['123'] })).status).toBe(400);
  });

  test('viewers and outsiders cannot change dependencies; a task from another board is not found', async () => {
    const [a, b] = [await make('Perm A'), await make('Perm B')];
    expect((await block(a, [b], rohan)).status).toBe(403); // viewer
    expect((await block(a, [b], kabir, data.portal._id)).status).toBe(403); // kabir is not on the portal board
    expect((await block(a, [b], ishita, data.portal._id)).status).toBe(404); // right board, wrong task: no IDOR
    expect((await aarav.put(`/api/deps/${data.fest._id}/tasks/${a._id}`).send({ blockedBy: [b._id] }).set('Origin', 'http://evil.example')).status).toBe(403);
  });

  test('needs a session', async () => {
    const res = await (await import('supertest')).default(app).put(`/api/deps/${data.fest._id}/tasks/${data.festTasks[0]._id}`).send({ blockedBy: [] });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/deps/:boardId/graph', () => {
  let boardId;
  let t;
  beforeAll(async () => {
    // A fresh board, so nothing has finished and the median cycle time falls back to 1 day.
    boardId = (await aarav.post('/api/boards').send({ name: 'Graph board', key: 'GRF' })).body.board._id;
    t = [];
    for (let i = 1; i <= 5; i += 1) t.push((await aarav.post(`/api/boards/${boardId}/tasks`).send({ title: `G${i}` })).body.task);
    // t2<-t1, t3<-t2, t4<-t1, t5<-t3,t4  (read "t2<-t1" as "t2 is blocked by t1")
    await block(t[1], [t[0]], aarav, boardId);
    await block(t[2], [t[1]], aarav, boardId);
    await block(t[3], [t[0]], aarav, boardId);
    await block(t[4], [t[2], t[3]], aarav, boardId);
  });

  test('layers, topological order and the critical path', async () => {
    const res = await aarav.get(`/api/deps/${boardId}/graph`);
    expect(res.status).toBe(200);
    const g = res.body;
    expect(g.medianCycleDays).toBe(1);
    expect(g.nodes.map((n) => [n.title, n.layer])).toEqual(expect.arrayContaining([['G1', 0], ['G2', 1], ['G3', 2], ['G4', 1], ['G5', 3]]));
    expect(g.order[0]).toBe(t[0]._id);
    expect(g.order.at(-1)).toBe(t[4]._id);
    expect(g.criticalPath).toEqual([t[0]._id, t[1]._id, t[2]._id, t[4]._id]); // the three-hop side, not G4
    expect(g.criticalDays).toBe(4);
    expect(g.edges.filter((e) => e.critical)).toHaveLength(3);
    expect(g.nodes.find((n) => n.title === 'G5').blockedBy).toBe(2);
  });

  test('a finished task stops counting toward the critical path', async () => {
    const done = (await aarav.get(`/api/boards/${boardId}`)).body.board.columns.find((c) => c.isDone)._id;
    await aarav.post(`/api/boards/${boardId}/tasks/${t[0]._id}/move`).send({ column: done, order: 10 });
    const g = (await aarav.get(`/api/deps/${boardId}/graph`)).body;
    expect(g.criticalPath).toEqual([t[1]._id, t[2]._id, t[4]._id]);
    expect(g.criticalDays).toBe(3);
    expect(g.nodes.find((n) => n.title === 'G2').blockedBy).toBe(0); // its only blocker is done
  });

  test('a board with no dependencies has an empty graph, and outsiders cannot read it', async () => {
    const empty = (await aarav.post('/api/boards').send({ name: 'No deps', key: 'NOD' })).body.board._id;
    expect((await aarav.get(`/api/deps/${empty}/graph`)).body).toMatchObject({ nodes: [], edges: [], criticalPath: [], criticalDays: 0 });
    expect((await kabir.get(`/api/deps/${boardId}/graph`)).status).toBe(403);
  });
});

describe('unblocking', () => {
  const notes = (user, task) => Notification.find({ user: user._id, task: task._id, type: 'unblocked' });

  test('finishing the last blocker tells the assignee, finishing only one does not', async () => {
    const [b1, b2] = [await make('Blocker one'), await make('Blocker two')];
    const waiting = await make('Waiting task', { assignees: [String(data.kabir._id)] });
    await block(waiting, [b1, b2]);
    await aarav.post(`${base()}/tasks/${b1._id}/move`).send({ column: col('Done'), order: 1 });
    await rulesIdle();
    expect(await notes(data.kabir, waiting)).toHaveLength(0);
    await aarav.post(`${base()}/tasks/${b2._id}/move`).send({ column: col('Done'), order: 2 });
    await rulesIdle();
    const list = await notes(data.kabir, waiting);
    expect(list).toHaveLength(1);
    const api = (await kabir.get('/api/notifications')).body.notifications.find((n) => n.type === 'unblocked');
    expect(api.task._id).toBe(waiting._id);
  });

  test('deleting a blocker removes it from the list and unblocks the task', async () => {
    const blocker = await make('Doomed blocker');
    const waiting = await make('Waits for doomed', { assignees: [String(data.kabir._id)] });
    await block(waiting, [blocker]);
    expect((await aarav.delete(`${base()}/tasks/${blocker._id}`)).status).toBe(204);
    await rulesIdle();
    expect((await Task.findById(waiting._id)).blockedBy).toHaveLength(0);
    expect(await notes(data.kabir, waiting)).toHaveLength(1);
  });
});
