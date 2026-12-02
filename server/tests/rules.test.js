import supertest from 'supertest';
import { Rule } from '../src/models/Rule.js';
import { Task } from '../src/models/Task.js';
import { Activity } from '../src/models/Activity.js';
import { Notification } from '../src/models/Notification.js';
import { Transition } from '../src/models/Transition.js';
import { events } from '../src/services/events.js';
import { rulesIdle, sweepDueRules, triggerMatches } from '../src/services/rules.js';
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
// Each test starts with no rules on the board.
beforeEach(() => Rule.deleteMany({}));

const boardId = () => String(data.fest._id);
const col = (name) => String(data.fest.columns.find((c) => c.name === name)._id);
const make = async (title, extra = {}) => (await aarav.post(`/api/boards/${boardId()}/tasks`).send({ title, column: col('To do'), ...extra })).body.task;
const move = (task, name, agent = aarav) => agent.post(`/api/boards/${boardId()}/tasks/${task._id}/move`).send({ column: col(name), order: 5 });
const addRule = (body, agent = aarav, id = boardId()) => agent.post(`/api/rules/${id}`).send(body);
const reload = (task) => Task.findById(task._id);
const ruleOn = (column, actions, name = 'test rule') => ({ name, trigger: { type: 'moved_to', column: col(column) }, actions });
const uid = (u) => String(u._id);

describe('rules API', () => {
  test('create, list, update, delete', async () => {
    const created = await addRule(ruleOn('Review', [{ type: 'add_label', label: 'qa' }], 'QA label'));
    expect(created.status).toBe(201);
    expect(created.body.rule).toMatchObject({ name: 'QA label', enabled: true, runCount: 0, trigger: { type: 'moved_to' } });
    const id = created.body.rule._id;

    expect((await aarav.get(`/api/rules/${boardId()}`)).body.rules).toHaveLength(1);
    const off = await aarav.patch(`/api/rules/${boardId()}/${id}`).send({ enabled: false });
    expect(off.body.rule.enabled).toBe(false);
    const edited = await aarav.patch(`/api/rules/${boardId()}/${id}`).send({ actions: [{ type: 'set_priority', priority: 'urgent' }] });
    expect(edited.body.rule.actions).toEqual([{ type: 'set_priority', priority: 'urgent' }]);
    expect((await aarav.delete(`/api/rules/${boardId()}/${id}`)).status).toBe(204);
    expect((await aarav.get(`/api/rules/${boardId()}`)).body.rules).toHaveLength(0);
    expect((await aarav.delete(`/api/rules/${boardId()}/${id}`)).status).toBe(404);
  });

  test('owner and editors may change rules, viewers may only read, outsiders get nothing', async () => {
    expect((await addRule(ruleOn('Review', [{ type: 'add_label', label: 'x' }]), kabir)).status).toBe(201); // editor
    const rule = (await Rule.findOne({ board: boardId() }))._id;
    expect((await addRule(ruleOn('Review', [{ type: 'add_label', label: 'x' }]), rohan)).status).toBe(403); // viewer
    expect((await rohan.patch(`/api/rules/${boardId()}/${rule}`).send({ enabled: false })).status).toBe(403);
    expect((await rohan.delete(`/api/rules/${boardId()}/${rule}`)).status).toBe(403);
    expect((await rohan.get(`/api/rules/${boardId()}`)).status).toBe(200);
    expect((await kabir.get(`/api/rules/${data.portal._id}`)).status).toBe(403); // not on that board
    expect((await supertest(app).get(`/api/rules/${boardId()}`)).status).toBe(401);
  });

  test('a rule cannot be edited through another board (no IDOR)', async () => {
    const rule = (await addRule(ruleOn('Review', [{ type: 'add_label', label: 'x' }]))).body.rule;
    const res = await ishita.patch(`/api/rules/${data.portal._id}/${rule._id}`).send({ enabled: false });
    expect(res.status).toBe(404);
    expect((await Rule.findById(rule._id)).enabled).toBe(true);
  });

  test.each([
    ['unknown trigger', { trigger: { type: 'on_full_moon' }, actions: [{ type: 'add_label', label: 'x' }] }],
    ['no actions', { trigger: { type: 'label_added', label: 'x' }, actions: [] }],
    ['unknown action', { trigger: { type: 'label_added', label: 'x' }, actions: [{ type: 'delete_everything' }] }],
    ['bad priority', { trigger: { type: 'label_added', label: 'x' }, actions: [{ type: 'set_priority', priority: 'asap' }] }],
    ['days out of range', { trigger: { type: 'due_within', days: 99 }, actions: [{ type: 'add_label', label: 'x' }] }],
    ['too many actions', { trigger: { type: 'label_added', label: 'x' }, actions: Array(6).fill({ type: 'add_label', label: 'x' }) }],
  ])('rejects %s', async (_name, body) => {
    expect((await addRule(body)).status).toBe(400);
  });

  test('columns and people must belong to the board', async () => {
    const foreignColumn = String(data.portal.columns[0]._id);
    expect((await addRule({ trigger: { type: 'moved_to', column: foreignColumn }, actions: [{ type: 'add_label', label: 'x' }] })).status).toBe(400);
    expect((await addRule(ruleOn('Review', [{ type: 'move', column: foreignColumn }]))).status).toBe(400);
    const outsider = uid(data.admin); // exists, but is not a member of the board
    expect((await addRule(ruleOn('Review', [{ type: 'assign', user: outsider }]))).status).toBe(400);
    expect((await addRule(ruleOn('Review', [{ type: 'notify', user: outsider }]))).status).toBe(400);
  });

  test('a board holds at most 25 rules', async () => {
    await Rule.insertMany(Array.from({ length: 25 }, () => ({ board: boardId(), trigger: { type: 'label_added', label: 'x' }, actions: [{ type: 'add_label', label: 'y' }], createdBy: data.aarav._id })));
    expect((await addRule(ruleOn('Review', [{ type: 'add_label', label: 'x' }]))).status).toBe(409);
  });
});

describe('rules firing', () => {
  test('moved_to fires exactly once and does all its actions', async () => {
    const rule = (await addRule(ruleOn('Review', [
      { type: 'assign', user: uid(data.meera) },
      { type: 'add_label', label: 'qa' },
      { type: 'set_priority', priority: 'high' },
    ], 'Send to QA'))).body.rule;
    const task = await make('Rule target');
    await move(task, 'Review');
    await rulesIdle();

    const after = await reload(task);
    expect(after.assignees.map(String)).toEqual([uid(data.meera)]);
    expect(after.labels).toEqual(['qa']);
    expect(after.priority).toBe('high');
    expect(String(after.column)).toBe(col('Review')); // add/assign/priority do not move it

    const feed = await Activity.find({ 'task._id': task._id, verb: 'automated' });
    expect(feed).toHaveLength(1);
    expect(feed[0].meta).toMatchObject({ rule: 'Send to QA', did: ['assigned Meera Joshi', 'added #qa', 'set priority to high'] });
    expect(String(feed[0].actor)).toBe(uid(data.aarav)); // attributed to whoever made the rule
    expect(await Notification.countDocuments({ task: task._id, user: data.meera._id, type: 'assigned' })).toBe(1);
    const stored = await Rule.findById(rule._id);
    expect(stored.runCount).toBe(1);
    expect(stored.lastRunAt).toBeInstanceOf(Date);

    // Moving it again to another column and back runs the rule again, once more, and no duplicates are added.
    await move(task, 'In progress');
    await move(task, 'Review');
    await rulesIdle();
    expect((await reload(task)).labels).toEqual(['qa']);
    expect((await reload(task)).assignees).toHaveLength(1);
    expect((await Rule.findById(rule._id)).runCount).toBe(1); // second run changed nothing, so it does not count
  });

  test('a move to a different column, a disabled rule, and another board do nothing', async () => {
    const rule = (await addRule(ruleOn('Review', [{ type: 'add_label', label: 'qa' }]))).body.rule;
    const task = await make('Quiet');
    await move(task, 'In progress');
    await rulesIdle();
    expect((await reload(task)).labels).toEqual([]);

    await aarav.patch(`/api/rules/${boardId()}/${rule._id}`).send({ enabled: false });
    await move(task, 'Review');
    await rulesIdle();
    expect((await reload(task)).labels).toEqual([]);

    // the rule on the fest board never touches the portal board
    await aarav.patch(`/api/rules/${boardId()}/${rule._id}`).send({ enabled: true });
    const other = data.portalTasks[0];
    const review = String(data.portal.columns.find((c) => c.name === 'Review')._id);
    await aarav.post(`/api/boards/${data.portal._id}/tasks/${other._id}/move`).send({ column: review, order: 7 });
    await rulesIdle();
    expect((await reload(other)).labels).not.toContain('qa');
  });

  test('a move action writes the ledger row (actor null) and shows up for everyone', async () => {
    await addRule(ruleOn('Review', [{ type: 'move', column: col('Done') }], 'Auto ship'));
    const task = await make('Ships itself');
    await move(task, 'Review');
    await rulesIdle();
    const after = await reload(task);
    expect(String(after.column)).toBe(col('Done'));
    expect(after.completedAt).toBeInstanceOf(Date);
    const rows = await Transition.find({ task: task._id }).sort({ at: 1, _id: 1 });
    expect(rows).toHaveLength(3); // created, moved by Aarav, moved by the rule
    expect(rows[2].actor).toBeNull();
    expect(String(rows[2].toCol)).toBe(col('Done'));
    expect(after.completedAt.getTime()).toBe(rows[2].at.getTime());
  });

  test('a two-rule loop stops at depth 1', async () => {
    // A: into Review -> push to In progress.  B: into In progress -> push to Review.
    const a = (await addRule(ruleOn('Review', [{ type: 'move', column: col('In progress') }], 'A'))).body.rule;
    const b = (await addRule(ruleOn('In progress', [{ type: 'move', column: col('Review') }], 'B'))).body.rule;
    const task = await make('Ping pong');

    await move(task, 'Review'); // a person moves it into Review: A fires, its move must not fire B
    await rulesIdle();
    expect(String((await reload(task)).column)).toBe(col('In progress'));
    expect((await Transition.find({ task: task._id })).length).toBe(3); // created, person, rule A. Not more.
    expect((await Rule.findById(a._id)).runCount).toBe(1);
    expect((await Rule.findById(b._id)).runCount).toBe(0);

    // The other way round: a person moves it into In progress, B fires and A stays quiet.
    const task2 = await make('Ping pong 2');
    await move(task2, 'In progress');
    await rulesIdle();
    expect(String((await reload(task2)).column)).toBe(col('Review'));
    expect(await Transition.countDocuments({ task: task2._id })).toBe(3);
    expect((await Rule.findById(a._id)).runCount).toBe(1);
    expect((await Rule.findById(b._id)).runCount).toBe(1);
  });

  test('actions that would change nothing are not recorded', async () => {
    await addRule(ruleOn('Review', [{ type: 'set_priority', priority: 'high' }]));
    const task = await make('Already high', { priority: 'high' });
    await move(task, 'Review');
    await rulesIdle();
    expect(await Activity.countDocuments({ 'task._id': task._id, verb: 'automated' })).toBe(0);
  });

  test('assign skips people who left the board; notify reaches members', async () => {
    await addRule(ruleOn('Review', [{ type: 'notify', user: uid(data.ishita) }], 'Tell Ishita'));
    const task = await make('Notify target');
    await move(task, 'Review');
    await rulesIdle();
    expect(await Notification.countDocuments({ task: task._id, user: data.ishita._id, type: 'automated' })).toBe(1);
    // a rule that points at someone no longer on the board is skipped quietly
    const gone = await Rule.create({ board: boardId(), trigger: { type: 'moved_to', column: col('Done') }, actions: [{ type: 'assign', user: data.admin._id }], createdBy: data.aarav._id });
    const t2 = await make('Assign ghost');
    await move(t2, 'Done');
    await rulesIdle();
    expect((await reload(t2)).assignees).toHaveLength(0);
    expect((await Rule.findById(gone._id)).runCount).toBe(0);
  });

  test('label_added fires for a task created with the label and for an update event, not for other labels', async () => {
    await addRule({ name: 'Bugs are high', trigger: { type: 'label_added', label: 'Bug' }, actions: [{ type: 'set_priority', priority: 'urgent' }] });
    const created = await make('Crash on start', { labels: ['bug'] }); // case-insensitive
    const other = await make('Just a chore', { labels: ['chore'] });
    await rulesIdle();
    expect((await reload(created)).priority).toBe('urgent');
    expect((await reload(other)).priority).toBe('medium');

    // The update event carries what was added; it fires at depth 0 only.
    const plain = await make('Gets labelled later');
    const payload = { board: data.fest, task: plain, added: ['bug'], actor: data.aarav };
    events.emit('task:updated', payload, 1);
    await rulesIdle();
    expect((await reload(plain)).priority).toBe('medium'); // depth 1: ignored
    events.emit('task:updated', payload, 0);
    await rulesIdle();
    expect((await reload(plain)).priority).toBe('urgent');
  });

  test('triggerMatches is exact about each trigger type', () => {
    const p = { toCol: data.fest.columns[3]._id, task: { labels: ['qa'] }, added: ['qa'] };
    expect(triggerMatches({ type: 'moved_to', column: data.fest.columns[3]._id }, 'moved', p)).toBe(true);
    expect(triggerMatches({ type: 'moved_to', column: data.fest.columns[3]._id }, 'created', p)).toBe(false);
    expect(triggerMatches({ type: 'moved_to', column: data.fest.columns[2]._id }, 'moved', p)).toBe(false);
    expect(triggerMatches({ type: 'label_added', label: 'QA' }, 'updated', p)).toBe(true);
    expect(triggerMatches({ type: 'label_added', label: 'qa' }, 'moved', p)).toBe(false);
    expect(triggerMatches({ type: 'due_within', days: 2 }, 'moved', p)).toBe(false);
  });
});

describe('due_within', () => {
  const inDays = (n) => new Date(Date.now() + n * 86_400_000);
  // The fixture's own tasks have due dates; take them out so only this test's tasks can match.
  beforeEach(() => Task.updateMany({}, { due: null }));

  test('the sweep runs a rule once for each task due inside the window', async () => {
    const rule = (await addRule({ name: 'Heads up', trigger: { type: 'due_within', days: 2 }, actions: [{ type: 'set_priority', priority: 'urgent' }, { type: 'add_label', label: 'soon' }] })).body.rule;
    const soon = await make('Due tomorrow', { due: inDays(1).toISOString() });
    const later = await make('Due next month', { due: inDays(20).toISOString() });
    const none = await make('No date');
    const finished = await make('Done already', { due: inDays(1).toISOString() });
    await move(finished, 'Done');
    await rulesIdle();

    expect(await sweepDueRules()).toBe(1);
    expect((await reload(soon)).priority).toBe('urgent');
    expect((await reload(soon)).labels).toEqual(['soon']);
    for (const t of [later, none, finished]) expect((await reload(t)).labels).toEqual([]);
    expect(await sweepDueRules()).toBe(0); // second sweep: already ran for this due date
    expect((await Rule.findById(rule._id)).runCount).toBe(1);
    expect(await Activity.countDocuments({ 'task._id': soon._id, verb: 'automated' })).toBe(1);

    // moving the due date earns a fresh run
    await aarav.patch(`/api/boards/${boardId()}/tasks/${soon._id}`).send({ due: inDays(1.5).toISOString(), priority: 'low', labels: [] });
    expect(await sweepDueRules()).toBe(1);
    expect((await reload(soon)).priority).toBe('urgent');
  });

  test('a disabled rule is not swept', async () => {
    await addRule({ trigger: { type: 'due_within', days: 3 }, actions: [{ type: 'add_label', label: 'soon' }], enabled: false });
    await make('Due soon but rule is off', { due: inDays(1).toISOString() });
    expect(await sweepDueRules()).toBe(0);
  });
});

describe('move action guards', () => {
  const didOf = async (task) => (await Activity.findOne({ 'task._id': task._id, verb: 'automated' })).meta.did;

  test('a card with an unfinished blocker is not moved', async () => {
    await addRule(ruleOn('Review', [{ type: 'move', column: col('In progress') }], 'Auto progress'));
    const blocker = await make('Blocker');
    const task = await make('Blocked card');
    await Task.updateOne({ _id: task._id }, { blockedBy: [blocker._id] });
    await move(task, 'Review');
    await rulesIdle();
    expect(String((await reload(task)).column)).toBe(col('Review'));
    expect(await didOf(task)).toEqual([`skipped move: blocked by ${data.fest.key}-${blocker.number}`]);
  });

  test('a move that lands over the column wipLimit still happens and says so', async () => {
    const BoardModel = data.fest.constructor;
    await BoardModel.updateOne({ _id: data.fest._id, 'columns._id': col('In progress') }, { $set: { 'columns.$.wipLimit': 1 } });
    try {
      await addRule(ruleOn('Review', [{ type: 'move', column: col('In progress') }], 'Auto progress'));
      const task = await make('Over the limit');
      await move(task, 'Review');
      await rulesIdle();
      expect(String((await reload(task)).column)).toBe(col('In progress'));
      const count = await Task.countDocuments({ board: boardId(), column: col('In progress') });
      expect(count).toBeGreaterThan(1);
      expect(await didOf(task)).toEqual([`moved to In progress (over limit: ${count} of 1)`]);
    } finally {
      await BoardModel.updateOne({ _id: data.fest._id, 'columns._id': col('In progress') }, { $set: { 'columns.$.wipLimit': 0 } });
    }
  });
});
