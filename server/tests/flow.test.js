import mongoose from 'mongoose';
import request from 'supertest';
import { Board } from '../src/models/Board.js';
import { Task } from '../src/models/Task.js';
import { Transition } from '../src/models/Transition.js';
import { DAY_MS, istDayKey, istDayStart } from '../src/utils/time.js';
import { cumulativeFlow, cycleTimes, dailyThroughput, finishTimes, groupByTask, hasFullHistory, stintStart, wipAges } from '../src/services/flow.js';
import { events } from '../src/services/events.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let aarav;
let kabir;
let data;
beforeAll(async () => {
  ({ app, data } = await boot());
  aarav = await agentFor(app, 'aarav@taskflow.app');
  kabir = await agentFor(app, 'kabir@taskflow.app');
});
afterAll(shutdown);

const oid = () => new mongoose.Types.ObjectId();
const NOW = Date.now();
const ago = (days) => new Date(NOW - days * DAY_MS); // an exact number of days before now
const istNoon = (daysBack) => new Date(istDayStart(new Date(NOW)).getTime() - daysBack * DAY_MS + 12 * 3600 * 1000);

// A fresh board per test: five default columns, owned by aarav. Returns helpers bound to it.
let boardCount = 0;
async function newBoard() {
  boardCount += 1;
  const res = await aarav.post('/api/boards').send({ name: `Flow lab ${boardCount}` });
  const board = res.body.board;
  const col = Object.fromEntries(board.columns.map((c) => [c.name, c._id]));
  let number = 0;
  const rows = [];
  const track = {
    board,
    col,
    url: `/api/flow/${board._id}`,
    rows,
    // A task document plus ledger rows: moves = [[at, toCol], ...]; the first is the creation.
    async task(title, moves, { column, completedAt = null } = {}) {
      number += 1;
      const last = moves.at(-1)[1];
      const doc = await Task.create({ board: board._id, column: column ?? last, order: number * 1024, number, title, createdBy: data.aarav._id, completedAt });
      await Board.updateOne({ _id: board._id }, { nextNumber: number + 1 }); // so tasks made through the API get the next number
      let from = null;
      for (const [at, to] of moves) {
        rows.push({ board: board._id, task: doc._id, fromCol: from, toCol: to, at, actor: data.aarav._id });
        from = to;
      }
      return doc;
    },
    // A task that was deleted: ledger rows only.
    ghost(moves) {
      const task = oid();
      let from = null;
      for (const [at, to] of moves) {
        rows.push({ board: board._id, task, fromCol: from, toCol: to, at, actor: data.aarav._id });
        from = to;
      }
    },
    async save() {
      await Transition.insertMany(rows.splice(0));
    },
  };
  return track;
}

describe('pure flow maths', () => {
  const [B, T, I, D] = ['b', 't', 'i', 'd'];
  const at = (n) => new Date(1_700_000_000_000 + n * DAY_MS);
  const row = (task, fromCol, toCol, n) => ({ task, fromCol, toCol, at: at(n) });

  test('stintStart: the first move out of intake starts the clock, going back to intake resets it, deletion ends it', () => {
    expect(stintStart([row('x', null, B, 0)], B)).toBeNull();
    expect(stintStart([row('x', null, B, 0), row('x', B, I, 2)], B)).toEqual(at(2));
    expect(stintStart([row('x', null, B, 0), row('x', B, I, 2), row('x', I, T, 3)], B)).toEqual(at(2)); // moving between started columns keeps the clock
    expect(stintStart([row('x', null, B, 0), row('x', B, I, 2), row('x', I, B, 3)], B)).toBeNull();
    expect(stintStart([row('x', null, B, 0), row('x', B, I, 2), row('x', I, B, 3), row('x', B, T, 5)], B)).toEqual(at(5));
    expect(stintStart([row('x', null, I, 1), row('x', I, null, 2)], B)).toBeNull();
    expect(stintStart([row('x', null, I, 1)], B)).toEqual(at(1)); // created straight into a started column
  });

  test('hasFullHistory is true only when the ledger starts at creation', () => {
    expect(hasFullHistory([row('x', null, B, 0)])).toBe(true);
    expect(hasFullHistory([row('x', B, I, 0)])).toBe(false);
    expect(hasFullHistory([])).toBe(false);
  });

  test('finishTimes: counts the entry into Done, ignores Done to Done, forgets a reopened task, keeps a deleted one', () => {
    const done = new Set([D, 'd2']);
    const rows = [
      row('a', null, B, 0), row('a', B, D, 1), // finished day 1
      row('b', null, B, 0), row('b', B, D, 1), row('b', D, I, 2), // reopened
      row('c', null, B, 0), row('c', B, D, 1), row('c', D, 'd2', 2), // moved between done columns
      row('d', null, B, 0), row('d', B, D, 3), row('d', D, null, 4), // finished then deleted
      row('e', null, B, 0), row('e', B, D, 1), row('e', D, I, 2), row('e', I, D, 5), // finished again
    ];
    expect(finishTimes(rows, done).map((d) => d.getTime()).sort()).toEqual([at(1), at(1), at(3), at(5)].map((d) => d.getTime()));
  });

  test('cycleTimes measures from the stint start to completedAt and skips tasks it cannot measure', () => {
    const rows = [
      row('a', null, B, 0), row('a', B, I, 1), row('a', I, D, 4),
      row('older', I, D, 4), // created before the ledger: first row is a move
      row('inflight', null, I, 0),
    ];
    const tasks = [
      { _id: 'a', number: 1, title: 'A', column: D, completedAt: at(4) },
      { _id: 'older', number: 2, title: 'Older', column: D, completedAt: at(4) },
      { _id: 'inflight', number: 3, title: 'In flight', column: I, completedAt: null },
    ];
    const out = cycleTimes({ rowsByTask: groupByTask(rows), tasks, intakeId: B });
    expect(out.points).toHaveLength(1);
    expect(out.points[0]).toMatchObject({ taskId: 'a', days: 3 });
    expect(out.unmeasured).toBe(1);
  });

  test('wipAges covers started, unfinished tasks only', () => {
    const rows = [row('wip', null, B, 0), row('wip', B, I, 1), row('backlog', null, B, 0), row('done', null, I, 0), row('done', I, D, 1)];
    const tasks = [
      { _id: 'wip', column: I, completedAt: null },
      { _id: 'backlog', column: B, completedAt: null },
      { _id: 'done', column: D, completedAt: at(1) },
    ];
    expect(wipAges({ rowsByTask: groupByTask(rows), tasks, intakeId: B, doneIds: new Set([D]), now: at(3.5) })).toEqual({ wip: 2.5 });
  });

  test('dailyThroughput starts at the first activity, not 30 days back, and ends today', () => {
    const now = new Date(NOW);
    const rows = [{ task: 'a', fromCol: null, toCol: B, at: ago(3) }, { task: 'a', fromCol: B, toCol: D, at: ago(1) }, { task: 'b', fromCol: null, toCol: D, at: ago(1) }];
    const out = dailyThroughput({ rows, doneIds: new Set([D]), now });
    expect(out).toHaveLength(4);
    expect(out[0]).toBe(0);
    expect(out.reduce((a, b) => a + b, 0)).toBe(2);
    expect(out[2]).toBe(2);
    expect(dailyThroughput({ rows: [], doneIds: new Set([D]), now })).toEqual([0]);
  });
});

describe('cumulative flow diagram', () => {
  test('matches a hand-made series, day by day', async () => {
    const t = await newBoard();
    const { Backlog: B, 'To do': T, 'In progress': I, Done: D } = t.col;
    // Task A: created day -4, started day -3, finished day -1.   Task B: created -3, to To do -2.
    // Task C: created in To do day -2, deleted day -1.           Task D: created today.
    await t.task('A', [[istNoon(4), B], [istNoon(3), I], [istNoon(1), D]]);
    await t.task('B', [[istNoon(3), B], [istNoon(2), T]]);
    t.ghost([[istNoon(2), T], [istNoon(1), null]]);
    await t.task('D', [[ago(0.001), B]]);
    await t.save();

    const res = await aarav.get(`${t.url}/cfd?days=7`);
    expect(res.status).toBe(200);
    expect(res.body.days).toHaveLength(7);
    const at = (back) => res.body.days.find((d) => d.day === istDayKey(new Date(istDayStart(new Date(NOW)).getTime() - back * DAY_MS)));
    const counts = (back) => ({ B: at(back).counts[B], T: at(back).counts[T], I: at(back).counts[I], D: at(back).counts[D] });
    expect(counts(6)).toEqual({ B: 0, T: 0, I: 0, D: 0 });
    expect(counts(5)).toEqual({ B: 0, T: 0, I: 0, D: 0 });
    expect(counts(4)).toEqual({ B: 1, T: 0, I: 0, D: 0 }); // A arrives
    expect(counts(3)).toEqual({ B: 1, T: 0, I: 1, D: 0 }); // A starts, B arrives
    expect(counts(2)).toEqual({ B: 0, T: 2, I: 1, D: 0 }); // B to To do, C arrives
    expect(counts(1)).toEqual({ B: 0, T: 1, I: 0, D: 1 }); // A done, C deleted
    expect(counts(0)).toEqual({ B: 1, T: 1, I: 0, D: 1 }); // D arrives
    expect(at(0).total).toBe(3);
    expect(res.body.columns.map((c) => c.name)).toEqual(['Backlog', 'To do', 'In progress', 'Review', 'Done']);
    expect(res.body.hasData).toBe(true);
  });

  test('days with no moves keep the running count (densify), and every band always sums to the tasks that exist', async () => {
    const t = await newBoard();
    await t.task('Long ago', [[istNoon(20), t.col.Backlog]]);
    await t.save();
    const res = await aarav.get(`${t.url}/cfd?days=30`);
    expect(res.body.days).toHaveLength(30);
    const nonZero = res.body.days.filter((d) => d.total === 1);
    expect(nonZero.length).toBe(21); // day -20 through today
    expect(res.body.days.at(-1).counts[t.col.Backlog]).toBe(1);
  });

  test('a board with no history answers with zeros and hasData false (the empty state)', async () => {
    const t = await newBoard();
    const res = await aarav.get(`${t.url}/cfd`);
    expect(res.status).toBe(200);
    expect(res.body.hasData).toBe(false);
    expect(res.body.days.every((d) => d.total === 0)).toBe(true);
  });

  test('the service can be called directly with a clock', async () => {
    const t = await newBoard();
    await t.task('X', [[istNoon(1), t.col.Backlog]]);
    await t.save();
    const out = await cumulativeFlow({ _id: new mongoose.Types.ObjectId(t.board._id), columns: t.board.columns }, { days: 7, now: new Date(NOW) });
    expect(out.days.at(-1).total).toBe(1);
  });

  test('is cached: the first call is a MISS, the second a HIT, and a task write clears it', async () => {
    const t = await newBoard();
    await t.task('Cache me', [[istNoon(1), t.col.Backlog]]);
    await t.save();
    const first = await aarav.get(`${t.url}/cfd?days=14`);
    const second = await aarav.get(`${t.url}/cfd?days=14`);
    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body).toEqual(first.body);
    const other = await aarav.get(`${t.url}/cfd?days=30`); // another key
    expect(other.headers['x-cache']).toBe('MISS');
    await aarav.post(`/api/boards/${t.board._id}/tasks`).send({ title: 'Live write', column: t.col.Backlog });
    expect((await aarav.get(`${t.url}/cfd?days=14`)).headers['x-cache']).toBe('MISS');
  });
});

describe('cache and the events bus', () => {
  test('a ledger event clears that board\'s flow keys, after the row is written', async () => {
    const t = await newBoard();
    await t.task('Primed', [[istNoon(1), t.col.Backlog]]);
    await t.save();
    expect((await aarav.get(`${t.url}/cfd`)).headers['x-cache']).toBe('MISS');
    expect((await aarav.get(`${t.url}/cfd`)).headers['x-cache']).toBe('HIT');
    events.emit('task:moved', { board: { _id: t.board._id } });
    await new Promise((r) => setTimeout(r, 20));
    expect((await aarav.get(`${t.url}/cfd`)).headers['x-cache']).toBe('MISS');
  });
});

describe('cycle time and aging', () => {
  async function boardWithHistory() {
    const t = await newBoard();
    const { Backlog: B, 'In progress': I, Done: D } = t.col;
    // five finished tasks with cycle times of exactly 1, 2, 3, 4 and 10 days
    for (const [i, days] of [1, 2, 3, 4, 10].entries()) {
      const start = ago(days + 1 + i * 0.01);
      const end = new Date(start.getTime() + days * DAY_MS);
      await t.task(`Done ${days}`, [[new Date(start.getTime() - 3600_000), B], [start, I], [end, D]], { completedAt: end });
    }
    await t.task('Started 6 days ago', [[ago(7), B], [ago(6), I]]);
    await t.task('Waiting in backlog', [[ago(5), B]]);
    await t.task('From before the ledger', [[ago(2), D]], { completedAt: ago(2) }); // first row is not a creation
    Object.assign(t.rows.at(-1), { fromCol: B });
    await t.save();
    return t;
  }

  test('cycle-time returns one point per measurable finished task with nearest-rank percentiles', async () => {
    const t = await boardWithHistory();
    const res = await aarav.get(`${t.url}/cycle-time`);
    expect(res.status).toBe(200);
    expect(res.body.points.map((p) => p.days).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 10]);
    expect(res.body).toMatchObject({ p50: 3, p85: 10, p95: 10, measured: 5, unmeasured: 1 });
    expect(res.body.points[0]).toEqual(expect.objectContaining({ taskId: expect.any(String), number: expect.any(Number), title: expect.any(String) }));
  });

  test('aging lists started, unfinished tasks only and gives the 85th percentile as the service level', async () => {
    const t = await boardWithHistory();
    const res = await aarav.get(`${t.url}/aging`);
    const ages = Object.values(res.body.aging);
    expect(ages).toHaveLength(1);
    expect(ages[0]).toBeCloseTo(6, 1);
    expect(res.body.sle).toBe(10);
    expect(res.body.p50).toBe(3);
    expect(res.headers['x-cache']).toBe('MISS');
    expect((await aarav.get(`${t.url}/aging`)).headers['x-cache']).toBe('HIT');
  });

  test('with fewer than five measured tasks there is no service level yet', async () => {
    const t = await newBoard();
    const { Backlog: B, 'In progress': I } = t.col;
    await t.task('One', [[ago(3), B], [ago(2), I]]);
    await t.save();
    const res = await aarav.get(`${t.url}/aging`);
    expect(res.body.sle).toBeNull();
    expect(res.body.p50).toBeNull();
    expect(Object.values(res.body.aging)[0]).toBeCloseTo(2, 1);
  });
});

describe('forecast endpoint', () => {
  // `count` tasks finished over `spread` distinct days, each created and started a day before.
  async function finishedBoard(count, spread) {
    const t = await newBoard();
    const { Backlog: B, 'In progress': I, Done: D } = t.col;
    for (let i = 0; i < count; i += 1) {
      const end = ago(1 + (i % spread));
      await t.task(`F${i}`, [[new Date(end.getTime() - 2 * DAY_MS), B], [new Date(end.getTime() - DAY_MS), I], [end, D]], { completedAt: end });
    }
    await t.save();
    return t;
  }

  test('422 with have and need until 10 tasks are finished across 5 days', async () => {
    const empty = await newBoard();
    const none = await aarav.get(`${empty.url}/forecast?remaining=5`);
    expect(none.status).toBe(422);
    expect(none.body).toMatchObject({ have: 0, need: 10, days: 0, needDays: 5 });
    expect(none.body.message).toMatch(/10 finished tasks across 5 days/);

    const few = await finishedBoard(9, 9);
    const nine = await aarav.get(`${few.url}/forecast?remaining=5`);
    expect(nine.status).toBe(422);
    expect(nine.body).toMatchObject({ have: 9, need: 10 });

    const oneBusyDay = await finishedBoard(12, 1);
    const crowd = await aarav.get(`${oneBusyDay.url}/forecast?days=5`);
    expect(crowd.status).toBe(422);
    expect(crowd.body).toMatchObject({ have: 12, need: 10, days: 1, needDays: 5 });
  });

  test('a 422 is never cached: the first request after enough tasks finish succeeds', async () => {
    const t = await finishedBoard(9, 9);
    expect((await aarav.get(`${t.url}/forecast?remaining=3`)).status).toBe(422);
    const { Backlog: B, Done: D } = t.col;
    await t.task('The tenth', [[ago(3), B], [ago(0.5), D]], { completedAt: ago(0.5) });
    await t.save();
    await aarav.post(`/api/boards/${t.board._id}/tasks`).send({ title: 'Poke the cache' }); // any write clears the board's cache
    expect((await aarav.get(`${t.url}/forecast?remaining=3`)).status).toBe(200);
  });

  test('when: dates at 50, 85 and 95 percent, ordered, cached on the second request', async () => {
    const t = await finishedBoard(12, 6);
    const a = await aarav.get(`${t.url}/forecast?remaining=8`);
    expect(a.status).toBe(200);
    expect(a.headers['x-cache']).toBe('MISS');
    expect(a.body).toMatchObject({ mode: 'when', remaining: 8, basis: { trials: 10000, finished: 12 } });
    for (const k of ['p50', 'p85', 'p95']) expect(a.body[k]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(a.body.days.p50).toBeLessThanOrEqual(a.body.days.p85);
    expect(a.body.days.p85).toBeLessThanOrEqual(a.body.days.p95);
    expect(a.body.p85 >= a.body.p50).toBe(true);
    const b = await aarav.get(`${t.url}/forecast?remaining=8`);
    expect(b.headers['x-cache']).toBe('HIT');
    expect(b.body).toEqual(a.body);
  });

  test('the same question about the same data always gets the same answer', async () => {
    const t = await finishedBoard(14, 7);
    const a = await aarav.get(`${t.url}/forecast?remaining=11`);
    await aarav.post(`/api/boards/${t.board._id}/tasks`).send({ title: 'Clears the cache, changes no history' });
    const b = await aarav.get(`${t.url}/forecast?remaining=11`);
    expect(b.headers['x-cache']).toBe('MISS');
    expect(b.body.days).toEqual(a.body.days);
  });

  test('how many: counts that shrink as confidence rises', async () => {
    const t = await finishedBoard(12, 6);
    const res = await aarav.get(`${t.url}/forecast?days=5`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ mode: 'howMany', days: 5 });
    expect(res.body.p95).toBeLessThanOrEqual(res.body.p85);
    expect(res.body.p85).toBeLessThanOrEqual(res.body.p50);
    expect(res.body.p50).toBeGreaterThan(0);
  });

  test.each([
    ['', 'neither'],
    ['?remaining=3&days=3', 'both'],
    ['?remaining=0', 'remaining below 1'],
    ['?remaining=501', 'remaining above 500'],
    ['?remaining=abc', 'remaining not a number'],
    ['?days=0', 'days below 1'],
  ])('rejects %s (%s) with 400 before doing any work', async (qs) => {
    const t = await newBoard();
    const res = await aarav.get(`${t.url}/forecast${qs}`);
    expect(res.status).toBe(400);
  });
});

describe('transitions (the ledger for replay)', () => {
  test('returns the board\'s rows oldest first and filters by from and to', async () => {
    const t = await newBoard();
    const a = await t.task('A', [[istNoon(5), t.col.Backlog], [istNoon(3), t.col['In progress']]]);
    await t.task('B', [[istNoon(4), t.col.Backlog]]);
    await t.save();
    const all = await aarav.get(`${t.url}/transitions`);
    expect(all.status).toBe(200);
    expect(all.body.truncated).toBe(false);
    expect(all.body.transitions.map((r) => r.at)).toEqual([istNoon(5), istNoon(4), istNoon(3)].map((d) => d.toISOString()));
    expect(all.body.transitions[0]).toEqual({ _id: expect.any(String), task: String(a._id), fromCol: null, toCol: t.col.Backlog, at: istNoon(5).toISOString(), actor: String(data.aarav._id) });
    const mid = await aarav.get(`${t.url}/transitions`).query({ from: istNoon(4).toISOString(), to: istNoon(4).toISOString() });
    expect(mid.body.transitions).toHaveLength(1);
    expect((await aarav.get(`${t.url}/transitions?from=not-a-date`)).status).toBe(400);
  });

  test('is written by real board activity: create, move and delete through the API show up', async () => {
    const t = await newBoard();
    const made = await aarav.post(`/api/boards/${t.board._id}/tasks`).send({ title: 'Live', column: t.col.Backlog });
    await aarav.post(`/api/boards/${t.board._id}/tasks/${made.body.task._id}/move`).send({ column: t.col.Done, order: 1 });
    const res = await aarav.get(`${t.url}/transitions`);
    expect(res.body.transitions.map((r) => [r.fromCol, r.toCol])).toEqual([[null, t.col.Backlog], [t.col.Backlog, t.col.Done]]);
  });
});

describe('access', () => {
  test.each(['transitions', 'aging', 'cfd', 'cycle-time', 'forecast?remaining=3'])('%s needs a session', async (path) => {
    const t = await newBoard();
    expect((await request(app).get(`${t.url}/${path}`)).status).toBe(401);
  });

  test.each(['transitions', 'aging', 'cfd', 'cycle-time', 'forecast?remaining=3'])('%s refuses a signed-in user who is not on the board (no IDOR)', async (path) => {
    const t = await newBoard();
    await t.task('Private', [[ago(2), t.col.Backlog]]);
    await t.save();
    const res = await kabir.get(`${t.url}/${path}`);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toMatch(/Private/);
  });

  test('a viewer can read, an unknown board is 404 and a malformed id is 400', async () => {
    const t = await newBoard();
    const invite = t.board.inviteCode;
    await kabir.post('/api/boards/join').send({ inviteCode: invite });
    await aarav.patch(`/api/boards/${t.board._id}/members/${data.kabir._id}`).send({ role: 'viewer' });
    expect((await kabir.get(`${t.url}/cfd`)).status).toBe(200);
    expect((await aarav.get(`/api/flow/${new mongoose.Types.ObjectId()}/cfd`)).status).toBe(404);
    expect((await aarav.get('/api/flow/not-an-id/cfd')).status).toBe(400);
  });

  test('days is bounded for the diagram', async () => {
    const t = await newBoard();
    expect((await aarav.get(`${t.url}/cfd?days=3`)).status).toBe(400);
    expect((await aarav.get(`${t.url}/cfd?days=181`)).status).toBe(400);
    expect((await aarav.get(`${t.url}/cfd?days=180`)).status).toBe(200);
  });
});
