import { Board } from '../src/models/Board.js';
import { Task } from '../src/models/Task.js';
import { Notification } from '../src/models/Notification.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
let aarav;
let kabir;
let rohan;
let admin;
let ishita;
beforeAll(async () => {
  ({ app, data } = await boot());
  [aarav, kabir, rohan, admin, ishita] = await Promise.all(
    ['aarav', 'kabir', 'rohan', 'admin', 'ishita'].map((n) => agentFor(app, `${n}@taskflow.app`)),
  );
});
afterAll(shutdown);

const festId = () => String(data.fest._id);
const doneColumn = (board) => board.columns.find((c) => c.isDone)._id;
const colId = (board, name) => board.columns.find((c) => c.name === name)._id;

describe('boards CRUD and roles', () => {
  test('list returns my boards with role and counts', async () => {
    const res = await aarav.get('/api/boards');
    expect(res.status).toBe(200);
    expect(res.body.boards.map((b) => b.key).sort()).toEqual(['FEST', 'PLC']);
    const fest = res.body.boards.find((b) => b.key === 'FEST');
    expect(fest.myRole).toBe('owner');
    expect(fest.taskCount).toBe(28);
    expect(fest.doneCount).toBe(12);
    expect(fest.inviteCode).toBe('FEST26');
    expect(fest.nextNumber).toBeUndefined();
    expect(fest.members[0].user).toMatchObject({ name: expect.any(String), hue: expect.any(Number) });
    expect(fest.members[0].user.id).toBeDefined();
  });

  test('create board gives default columns, owner role and a valid invite code', async () => {
    const res = await kabir.post('/api/boards').send({ name: 'Study Group Planner' });
    expect(res.status).toBe(201);
    const { board } = res.body;
    expect(board.columns.map((c) => c.name)).toEqual(['Backlog', 'To do', 'In progress', 'Review', 'Done']);
    expect(board.columns.filter((c) => c.isDone)).toHaveLength(1);
    expect(board.key).toBe('SGP');
    expect(board.inviteCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(board.members).toHaveLength(1);
    expect(board.members[0].role).toBe('owner');
  });

  test('create board validates input with an errors map', async () => {
    const res = await kabir.post('/api/boards').send({ name: 'X', key: 'toolongkey', color: 'red' });
    expect(res.status).toBe(400);
    expect(res.body.errors).toMatchObject({ name: expect.any(String), key: expect.any(String), color: expect.any(String) });
  });

  test('only the owner can rename; editors get 403', async () => {
    expect((await kabir.patch(`/api/boards/${festId()}`).send({ name: 'Nope Fest' })).status).toBe(403);
    const ok = await aarav.patch(`/api/boards/${festId()}`).send({ name: 'Campus Fest App', color: '#c6f432' });
    expect(ok.status).toBe(200);
  });

  test('unknown board is 404, non-member is 403', async () => {
    expect((await aarav.get('/api/boards/64b000000000000000000000')).status).toBe(404);
    const portalId = String(data.portal._id);
    expect((await kabir.get(`/api/boards/${portalId}`)).status).toBe(403);
    expect((await kabir.get(`/api/boards/${portalId}/tasks`)).status).toBe(403);
    expect((await kabir.get(`/api/boards/${portalId}/dashboard`)).status).toBe(403);
  });

  test('viewer can read but cannot create a task (403) or see the invite code', async () => {
    const read = await rohan.get(`/api/boards/${festId()}`);
    expect(read.status).toBe(200);
    expect(read.body.myRole).toBe('viewer');
    expect(read.body.board.inviteCode).toBeUndefined();
    expect((await rohan.get(`/api/boards/${festId()}/tasks`)).status).toBe(200);
    const write = await rohan.post(`/api/boards/${festId()}/tasks`).send({ title: 'Sneaky task' });
    expect(write.status).toBe(403);
    expect(await Task.countDocuments({ title: 'Sneaky task' })).toBe(0);
  });

  test('platform admin can read any board but every write is 403', async () => {
    const read = await admin.get(`/api/boards/${festId()}/tasks`);
    expect(read.status).toBe(200);
    expect((await admin.get(`/api/boards/${festId()}/dashboard`)).status).toBe(200);
    const write = await admin.post(`/api/boards/${festId()}/tasks`).send({ title: 'Admin task' });
    expect(write.status).toBe(403);
    expect((await admin.patch(`/api/boards/${festId()}`).send({ name: 'Hijacked' })).status).toBe(403);
    expect((await admin.delete(`/api/boards/${festId()}/members/${data.kabir._id}`)).status).toBe(403);
  });

  test('join by invite code makes an editor; wrong code is 404; joining twice is harmless', async () => {
    const joiner = await agentFor(app, 'meera@taskflow.app');
    const none = await joiner.post('/api/boards/join').send({ inviteCode: 'ZZZZZZ' });
    expect(none.status).toBe(404);
    const res = await joiner.post('/api/boards/join').send({ inviteCode: 'place6' });
    expect(res.status).toBe(200); // Meera is already a member of Placement Portal
    const rohanJoin = await rohan.post('/api/boards/join').send({ inviteCode: 'PLACE6' });
    expect(rohanJoin.status).toBe(200);
    expect(rohanJoin.body.board.members.find((m) => m.user._id === String(data.rohan._id)).role).toBe('editor');
    expect(rohanJoin.body.board.inviteCode).toBe('PLACE6');
    expect((await rohan.post('/api/boards/join').send({ inviteCode: 'PLACE6' })).status).toBe(200);
    const board = await Board.findById(data.portal._id);
    expect(board.members.filter((m) => String(m.user) === String(data.rohan._id))).toHaveLength(1);
  });

  test('owner changes roles, rotates the invite code, removes members; owner cannot leave', async () => {
    const id = String(data.portal._id);
    const role = await ishita.patch(`/api/boards/${id}/members/${data.rohan._id}`).send({ role: 'viewer' });
    expect(role.status).toBe(200);
    expect(role.body.board.members.find((m) => m.user._id === String(data.rohan._id)).role).toBe('viewer');
    expect((await ishita.patch(`/api/boards/${id}/members/${data.rohan._id}`).send({ role: 'owner' })).status).toBe(400);

    const rotated = await ishita.post(`/api/boards/${id}/invite/rotate`);
    expect(rotated.status).toBe(200);
    expect(rotated.body.inviteCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(rotated.body.inviteCode).not.toBe('PLACE6');
    expect((await aarav.post(`/api/boards/${id}/invite/rotate`)).status).toBe(403);

    expect((await ishita.delete(`/api/boards/${id}/members/${data.ishita._id}`)).status).toBe(400);
    expect((await rohan.delete(`/api/boards/${id}/members/${data.aarav._id}`)).status).toBe(403);
    const leave = await rohan.delete(`/api/boards/${id}/members/${data.rohan._id}`);
    expect(leave.status).toBe(200);
    expect(leave.body.board.inviteCode).toBeUndefined();
    expect((await rohan.get(`/api/boards/${id}`)).status).toBe(403);
  });

  test('columns: add, rename, refuse to delete one that has tasks, delete an empty one', async () => {
    const add = await kabir.post(`/api/boards/${festId()}/columns`).send({ name: 'Blocked', color: '#ff5d5d' });
    expect(add.status).toBe(200);
    const col = add.body.board.columns.at(-1);
    expect(col).toMatchObject({ name: 'Blocked', isDone: false });
    expect((await kabir.patch(`/api/boards/${festId()}/columns/${col._id}`).send({ name: 'Waiting' })).body.board.columns.at(-1).name).toBe('Waiting');
    const withTasks = colId(add.body.board, 'To do');
    expect((await kabir.delete(`/api/boards/${festId()}/columns/${withTasks}`)).status).toBe(409);
    expect((await rohan.post(`/api/boards/${festId()}/columns`).send({ name: 'Nope' })).status).toBe(403);
    const del = await kabir.delete(`/api/boards/${festId()}/columns/${col._id}`);
    expect(del.status).toBe(200);
    expect(del.body.board.columns).toHaveLength(5);
  });

  test('deleting a board removes its tasks, comments, activity and notifications', async () => {
    const created = await kabir.post('/api/boards').send({ name: 'Throwaway Board' });
    const id = created.body.board._id;
    await kabir.post(`/api/boards/${id}/tasks`).send({ title: 'Temporary' });
    expect((await aarav.delete(`/api/boards/${id}`)).status).toBe(403);
    expect((await kabir.delete(`/api/boards/${id}`)).status).toBe(204);
    expect(await Task.countDocuments({ board: id })).toBe(0);
    expect(await Notification.countDocuments({ board: id })).toBe(0);
    expect((await kabir.get(`/api/boards/${id}`)).status).toBe(404);
  });
});

describe('IDOR: tasks are scoped to the board in the URL', () => {
  test('a task from board A is 404 through board B for every task route', async () => {
    const task = await Task.findOne({ board: data.portal._id, title: 'Company profile page' });
    const via = `/api/boards/${festId()}/tasks/${task._id}`; // Aarav is a member of both boards
    expect((await aarav.get(via)).status).toBe(404);
    expect((await aarav.patch(via).send({ title: 'Hijacked' })).status).toBe(404);
    expect((await aarav.post(`${via}/move`).send({ column: String(doneColumn(data.fest)), order: 1 })).status).toBe(404);
    expect((await aarav.post(`${via}/comments`).send({ body: 'hi' })).status).toBe(404);
    expect((await aarav.delete(`${via}/attachments/64b000000000000000000000`)).status).toBe(404);
    expect((await aarav.delete(via)).status).toBe(404);
    const after = await Task.findById(task._id);
    expect(after.title).toBe('Company profile page');
  });

  test('moving a task into a column of another board is rejected', async () => {
    const festTask = data.festTasks.find((t) => t.title === 'Refund policy page');
    const foreignColumn = data.portal.columns[1]._id;
    const res = await aarav.post(`/api/boards/${festId()}/tasks/${festTask._id}/move`).send({ column: String(foreignColumn), order: 10 });
    expect(res.status).toBe(400);
  });
});

describe('review fixes', () => {
  test('the Done column cannot be deleted even when it is empty', async () => {
    const { body } = await kabir.post('/api/boards').send({ name: 'Empty Done Board' });
    const done = body.board.columns.find((c) => c.isDone);
    const res = await kabir.delete(`/api/boards/${body.board._id}/columns/${done._id}`);
    expect(res.status).toBe(409);
  });

  test('writes from an unknown Origin are blocked; our own origin and no origin pass', async () => {
    expect((await kabir.post('/api/boards').set('Origin', 'https://evil.example').send({ name: 'Nope board' })).status).toBe(403);
    expect((await kabir.post('/api/boards').set('Origin', 'http://localhost:5180').send({ name: 'Fine board' })).status).toBe(201);
    expect((await kabir.get('/api/boards').set('Origin', 'https://evil.example')).status).toBe(200);
  });

  test('an admin opening a board sees viewer rights plus an adminView flag', async () => {
    const res = await admin.get(`/api/boards/${festId()}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ myRole: 'viewer', adminView: true });
    expect((await aarav.get(`/api/boards/${festId()}`)).body.adminView).toBe(false);
  });

  test('removing a member also clears their notifications for that board', async () => {
    const { body } = await kabir.post('/api/boards').send({ name: 'Notify Cleanup Board' });
    const joined = await rohan.post('/api/boards/join').send({ inviteCode: body.board.inviteCode });
    expect(joined.status).toBe(200);
    const uid = (await rohan.get('/api/auth/me')).body.user.id;
    const task = (await kabir.post(`/api/boards/${body.board._id}/tasks`).send({ title: 'Ping Rohan', assignees: [uid] })).body.task;
    expect(task).toBeDefined();
    expect(await Notification.countDocuments({ user: uid, board: body.board._id })).toBeGreaterThan(0);
    expect((await kabir.delete(`/api/boards/${body.board._id}/members/${uid}`)).status).toBe(200);
    expect(await Notification.countDocuments({ user: uid, board: body.board._id })).toBe(0);
  });
});

describe('work limits', () => {
  test('editors set a column work limit; bad values are rejected; viewers cannot', async () => {
    const board = (await aarav.get(`/api/boards/${festId()}`)).body.board;
    const review = board.columns.find((c) => c.name === 'Review');
    expect(review.wipLimit).toBe(3);
    const ok = await aarav.patch(`/api/boards/${festId()}/columns/${review._id}`).send({ wipLimit: 2 });
    expect(ok.status).toBe(200);
    expect(ok.body.board.columns.find((c) => c._id === review._id).wipLimit).toBe(2);
    expect((await aarav.patch(`/api/boards/${festId()}/columns/${review._id}`).send({ wipLimit: -1 })).status).toBe(400);
    expect((await rohan.patch(`/api/boards/${festId()}/columns/${review._id}`).send({ wipLimit: 5 })).status).toBe(403);
  });
});
