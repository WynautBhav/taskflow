import crypto from 'node:crypto';
import request from 'supertest';
import { Transition } from '../src/models/Transition.js';
import { Task } from '../src/models/Task.js';
import { Board } from '../src/models/Board.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
let aarav;
let secret;
beforeAll(async () => {
  ({ app, data } = await boot());
  aarav = await agentFor(app, 'aarav@taskflow.app');
  secret = (await aarav.post(`/api/github/${data.fest._id}/secret`)).body.secret;
});
afterAll(shutdown);

const sign = (raw, key = secret) => `sha256=${crypto.createHmac('sha256', key).update(raw).digest('hex')}`;
const hook = (boardId, event, body, { key, signature } = {}) => {
  const raw = JSON.stringify(body);
  return request(app)
    .post(`/api/github/${boardId}/webhook`)
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', event)
    .set('X-Hub-Signature-256', signature ?? sign(raw, key))
    .send(raw);
};
const newTask = async (title) => (await aarav.post(`/api/boards/${data.fest._id}/tasks`).send({ title })).body.task;
const doneId = () => data.fest.columns.find((c) => c.isDone)._id;

describe('github webhook', () => {
  test('secret is returned once and config reports connected', async () => {
    const cfg = await aarav.get(`/api/github/${data.fest._id}/config`);
    expect(cfg.status).toBe(200);
    expect(cfg.body).toEqual({ connected: true, webhookPath: `/api/github/${data.fest._id}/webhook` });
    expect(secret).toMatch(/^[0-9a-f]{48}$/);
    expect(JSON.stringify(cfg.body)).not.toContain(secret);
    expect((await Board.findById(data.fest._id)).githubSecret).toBeUndefined();
  });

  test('a valid signature moves FEST-n to Done and writes a transition', async () => {
    const task = await newTask('Fix me via commit');
    const res = await hook(data.fest._id, 'push', { commits: [{ id: 'abcdef123', message: `Fixes FEST-${task.number} and closes PLC-1` }] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ moved: [`FEST-${task.number}`], blocked: [] });
    const fresh = await Task.findById(task._id);
    expect(String(fresh.column)).toBe(String(doneId()));
    expect(fresh.completedAt).toBeTruthy();
    const last = (await Transition.find({ task: task._id }).sort({ at: 1, _id: 1 })).at(-1);
    expect(String(last.toCol)).toBe(String(doneId()));
    expect(last.actor).toBeNull();
    // Already done: a repeat delivery moves nothing.
    const again = await hook(data.fest._id, 'push', { commits: [{ message: `fix FEST-${task.number}` }] });
    expect(again.body).toEqual({ moved: [], blocked: [] });
  });

  test('a card with an unfinished blocker is reported, not closed', async () => {
    const blocker = await newTask('Blocker');
    const task = await newTask('Waits on blocker');
    await Task.updateOne({ _id: task._id }, { $set: { blockedBy: [blocker._id] } });
    const res = await hook(data.fest._id, 'push', { commits: [{ id: 'b1', message: `fixes FEST-${task.number}` }] });
    expect(res.body).toEqual({ moved: [], blocked: [`FEST-${task.number}`] });
    expect((await Task.findById(task._id)).completedAt).toBeNull();
  });

  test('a bad signature is rejected and moves nothing', async () => {
    const task = await newTask('Untouched');
    const res = await hook(data.fest._id, 'push', { commits: [{ message: `fixes FEST-${task.number}` }] }, { key: 'wrong-secret' });
    expect(res.status).toBe(401);
    expect((await hook(data.fest._id, 'push', {}, { signature: 'sha256=short' })).status).toBe(401);
    expect(String((await Task.findById(task._id)).column)).not.toBe(String(doneId()));
  });

  test('ping answers 200', async () => {
    const res = await hook(data.fest._id, 'ping', { zen: 'hi' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  test('a different board key is ignored', async () => {
    const task = await newTask('Other key');
    const res = await hook(data.fest._id, 'push', { commits: [{ message: `closes PLC-${task.number}` }] });
    expect(res.body).toEqual({ moved: [], blocked: [] });
    expect(String((await Task.findById(task._id)).column)).not.toBe(String(doneId()));
  });

  test('a board with no secret cannot be hit, and unknown boards 404', async () => {
    expect((await hook(data.portal._id, 'ping', {}, { key: 'x' })).status).toBe(401);
    expect((await hook('64b000000000000000000000', 'ping', {})).status).toBe(404);
  });

  test('only the owner manages the secret', async () => {
    const kabir = await agentFor(app, 'kabir@taskflow.app');
    expect((await kabir.post(`/api/github/${data.fest._id}/secret`)).status).toBe(403);
    expect((await kabir.get(`/api/github/${data.fest._id}/config`)).status).toBe(403);
    expect((await request(app).post(`/api/github/${data.fest._id}/secret`)).status).toBe(401);
  });

  test('rotating the secret invalidates the old one', async () => {
    const fresh = (await aarav.post(`/api/github/${data.fest._id}/secret`)).body.secret;
    expect((await hook(data.fest._id, 'ping', {}, { key: secret })).status).toBe(401);
    expect((await hook(data.fest._id, 'ping', {}, { key: fresh })).status).toBe(200);
  });
});
