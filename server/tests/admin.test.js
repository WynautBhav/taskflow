import { cache } from '../src/services/cache.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
beforeAll(async () => ({ app, data } = await boot()));
afterAll(shutdown);

describe('admin', () => {
  test('regular users are refused', async () => {
    const aarav = await agentFor(app, 'aarav@taskflow.app');
    for (const path of ['/api/admin/stats', '/api/admin/users', '/api/admin/boards']) {
      expect((await aarav.get(path)).status).toBe(403);
    }
  });

  test('stats are cached and cleared by a task write', async () => {
    cache._reset();
    const admin = await agentFor(app, 'admin@taskflow.app');
    const a = await admin.get('/api/admin/stats');
    expect(a.status).toBe(200);
    expect(a.headers['x-cache']).toBe('MISS');
    expect(a.body).toMatchObject({ users: 6, boards: 2, tasks: 40 });
    expect((await admin.get('/api/admin/stats')).headers['x-cache']).toBe('HIT');

    const aarav = await agentFor(app, 'aarav@taskflow.app');
    await aarav.post(`/api/boards/${data.fest._id}/tasks`).send({ title: 'One more' });
    const b = await admin.get('/api/admin/stats');
    expect(b.headers['x-cache']).toBe('MISS');
    expect(b.body.tasks).toBe(41);
  });

  test('users and boards lists, and role changes', async () => {
    const admin = await agentFor(app, 'admin@taskflow.app');
    const users = await admin.get('/api/admin/users?q=kabir');
    expect(users.body.total).toBe(1);
    expect(users.body.users[0]).toMatchObject({ email: 'kabir@taskflow.app', role: 'user', boards: 1 });
    const boards = await admin.get('/api/admin/boards');
    expect(boards.body.boards.find((b) => b.key === 'FEST')).toMatchObject({ members: 5, taskCount: expect.any(Number) });
    expect(boards.body.boards[0].inviteCode).toBeUndefined();
    expect((await admin.patch(`/api/admin/users/${data.admin._id}/role`).send({ role: 'user' })).status).toBe(400);
    const promoted = await admin.patch(`/api/admin/users/${data.rohan._id}/role`).send({ role: 'admin' });
    expect(promoted.status).toBe(200);
    expect(promoted.body.user.role).toBe('admin');
  });
});
