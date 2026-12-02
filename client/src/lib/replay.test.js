// Run with: node --test src/lib/replay.test.js   (no browser, no network)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardAt, ledgerCoverage, replayRange, setReplayActive, replayActive, registerLedgerSource } from './replay.js';

const DAY = 86400000;
const T0 = Date.parse('2026-11-01T00:00:00Z');
const at = (d) => new Date(T0 + d * DAY).toISOString();
const columns = [
  { _id: 'b', name: 'Backlog', isDone: false },
  { _id: 'i', name: 'In progress', isDone: false },
  { _id: 'r', name: 'Review', isDone: false },
  { _id: 'd', name: 'Done', isDone: true },
];
const row = (task, fromCol, toCol, d) => ({ task, fromCol, toCol, at: at(d) });
const ids = (list) => list.map((t) => `${t._id}:${t.column}`).sort();

test('exact: the column at a moment is the last ledger row at or before it', () => {
  const tasks = [{ _id: 'a', board: 'x', createdAt: at(0), completedAt: at(6), column: 'd' }];
  const ledger = [row('a', null, 'b', 0), row('a', 'b', 'i', 2), row('a', 'i', 'r', 3), row('a', 'r', 'd', 6)];
  assert.deepEqual(boardAt(tasks, columns, T0 - 1, ledger), []);
  assert.deepEqual(ids(boardAt(tasks, columns, T0 + 1 * DAY, ledger)), ['a:b']);
  assert.deepEqual(ids(boardAt(tasks, columns, T0 + 2 * DAY, ledger)), ['a:i']); // a row exactly at the instant counts
  assert.deepEqual(ids(boardAt(tasks, columns, T0 + 5 * DAY, ledger)), ['a:r']);
  assert.deepEqual(ids(boardAt(tasks, columns, T0 + 9 * DAY, ledger)), ['a:d']);
});

test('exact: a task that skipped a column, went back, or was reopened is placed where it really was', () => {
  const tasks = [{ _id: 'a', board: 'x', createdAt: at(0), completedAt: null, column: 'i' }];
  const ledger = [row('a', null, 'b', 0), row('a', 'b', 'd', 1), row('a', 'd', 'i', 4)];
  assert.deepEqual(ids(boardAt(tasks, columns, T0 + 2 * DAY, ledger)), ['a:d']);
  assert.equal(boardAt(tasks, columns, T0 + 2 * DAY, ledger)[0].completedAt, at(1));
  const reopened = boardAt(tasks, columns, T0 + 5 * DAY, ledger)[0];
  assert.equal(reopened.column, 'i');
  assert.equal(reopened.completedAt, null);
});

test('exact: stages before Done are not estimated, so a fast task is never shown in a stage it skipped', () => {
  const tasks = [{ _id: 'a', board: 'x', createdAt: at(0), completedAt: at(10), column: 'd' }];
  const ledger = [row('a', null, 'b', 0), row('a', 'b', 'd', 10)]; // straight from Backlog to Done
  for (let d = 0; d < 10; d += 1) assert.deepEqual(ids(boardAt(tasks, columns, T0 + d * DAY + 1, ledger)), ['a:b']);
  // the old estimate would have walked it through In progress and Review
  assert.notDeepEqual(ids(boardAt(tasks, columns, T0 + 5 * DAY, null)), ['a:b']);
});

test('older tasks without ledger rows, or with a ledger that starts mid-life, fall back to the estimate', () => {
  const tasks = [
    { _id: 'old', board: 'x', createdAt: at(0), completedAt: at(8), column: 'd' },
    { _id: 'partial', board: 'x', createdAt: at(0), completedAt: at(8), column: 'd' },
    { _id: 'fresh', board: 'x', createdAt: at(0), completedAt: null, column: 'i' },
  ];
  const ledger = [row('partial', 'i', 'd', 8), row('fresh', null, 'b', 0), row('fresh', 'b', 'i', 3)];
  const frame = boardAt(tasks, columns, T0 + 4 * DAY, ledger);
  assert.equal(frame.find((t) => t._id === 'fresh').column, 'i'); // exact
  assert.ok(['i', 'r'].includes(frame.find((t) => t._id === 'old').column)); // estimated stage
  assert.equal(frame.find((t) => t._id === 'partial').completedAt, null);
  assert.deepEqual(ledgerCoverage(tasks, ledger), { exact: 1, estimated: 2 });
  assert.deepEqual(ledgerCoverage(tasks, null), { exact: 0, estimated: 3 });
});

test('a task deleted in the ledger is gone after the delete, and a removed column falls back to the estimate', () => {
  const gone = [{ _id: 'a', board: 'x', createdAt: at(0), completedAt: null, column: 'b' }];
  const ledger = [row('a', null, 'b', 0), row('a', 'b', null, 3), row('a', null, 'b', 5)];
  assert.equal(boardAt(gone, columns, T0 + 4 * DAY, ledger).length, 0);
  assert.equal(boardAt(gone, columns, T0 + 6 * DAY, ledger).length, 1);
  const orphan = [{ _id: 'o', board: 'x', createdAt: at(0), completedAt: null, column: 'b' }];
  assert.equal(boardAt(orphan, columns, T0 + DAY, [row('o', null, 'zzz', 0)]).length, 1);
});

test('uses the registered ledger source when none is passed, and replayRange reaches back to the first row', () => {
  const rows = [row('a', null, 'b', -3)];
  const warmed = [];
  registerLedgerSource({ rows: (boardId) => (boardId === 'x' ? rows : null), warm: (boardId) => warmed.push(boardId) });
  const tasks = [{ _id: 'a', board: 'x', createdAt: at(0), completedAt: null, column: 'b' }];
  assert.equal(boardAt(tasks, columns, T0 - 2 * DAY).length, 1); // exists at -2d only because the ledger says so
  const range = replayRange({ _id: 'x', createdAt: at(0) }, tasks);
  assert.equal(range.from, T0 - 3 * DAY);
  assert.deepEqual(warmed, ['x']);
  registerLedgerSource({ rows: () => null, warm: () => {} });
});

test('the replay-active flag notifies subscribers once per change', () => {
  let calls = 0;
  const off = replayActive.subscribe(() => (calls += 1));
  setReplayActive(true);
  setReplayActive(true);
  assert.equal(replayActive.get(), true);
  setReplayActive(false);
  off();
  assert.equal(calls, 2);
});
