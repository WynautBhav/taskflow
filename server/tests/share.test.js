import { Task } from '../src/models/Task.js';
import { boot, shutdown, agentFor } from './setup.js';
import request from 'supertest';

let app;
let data;
let aarav;
let kabir;
beforeAll(async () => {
  ({ app, data } = await boot());
  [aarav, kabir] = await Promise.all(['aarav', 'kabir'].map((n) => agentFor(app, `${n}@taskflow.app`)));
});
afterAll(shutdown);

const url = () => `/api/share/${data.fest._id}`;

describe('public share link', () => {
  test('owner creates, rotates and revokes; editor is refused', async () => {
    expect((await aarav.get(url())).body).toEqual({ token: null });
    const a = await aarav.post(url());
    expect(a.status).toBe(200);
    expect(a.body.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect((await aarav.get(url())).body.token).toBe(a.body.token);

    const b = await aarav.post(url());
    expect(b.body.token).not.toBe(a.body.token);
    expect((await request(app).get(`/api/share/public/${a.body.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/share/public/${b.body.token}`)).status).toBe(200);

    expect((await kabir.post(url())).status).toBe(403);
    expect((await kabir.get(url())).status).toBe(403);
    expect((await kabir.delete(url())).status).toBe(403);
    expect((await request(app).post(url())).status).toBe(401);

    expect((await aarav.delete(url())).status).toBe(204);
    expect((await aarav.get(url())).body).toEqual({ token: null });
    expect((await request(app).get(`/api/share/public/${b.body.token}`)).status).toBe(404);
  });

  test('public view leaks nothing private', async () => {
    const { token } = (await aarav.post(url())).body;
    const res = await request(app).get(`/api/share/public/${token}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.board).toMatchObject({ name: data.fest.name, key: 'FEST' });
    expect(Object.keys(res.body.board.columns[0]).sort()).toEqual(['_id', 'isDone', 'name']);
    expect(res.body.tasks).toHaveLength(28);
    expect(Object.keys(res.body.tasks[0]).sort()).toEqual(
      ['_id', 'assignees', 'column', 'completedAt', 'dueDate', 'labels', 'number', 'priority', 'title'],
    );
    expect(res.body.tasks.some((t) => t.assignees.length)).toBe(true);
    for (const t of res.body.tasks) for (const a of t.assignees) expect(a).toMatch(/^[A-Z]{1,2}$/);

    await Task.updateOne({ board: data.fest._id }, { description: 'SECRET-DESC' });
    const json = JSON.stringify((await request(app).get(`/api/share/public/${token}`)).body);
    for (const bad of ['@', 'inviteCode', 'FEST26', 'description', 'SECRET-DESC', 'comment', 'attachment', 'shareToken', 'members']) {
      expect(json).not.toContain(bad);
    }
    expect((await request(app).get('/api/share/public/nope')).status).toBe(404);
    expect((await request(app).get(`/api/share/public/${'a'.repeat(32)}`)).status).toBe(404);
  });
});
