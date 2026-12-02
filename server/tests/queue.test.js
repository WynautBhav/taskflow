import request from 'supertest';
import { queues, queueConfig } from '../src/services/queue.js';
import { queueMail, sentLog, setTransport } from '../src/services/mailer.js';
import { startWorkers, _resetWorkers } from '../src/jobs/workers/index.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let admin;
let aarav;
beforeAll(async () => {
  queueConfig.backoffMs = 5; // 5 ms, 10 ms instead of 2 s, 4 s
  ({ app } = await boot());
  admin = await agentFor(app, 'admin@taskflow.app');
  aarav = await agentFor(app, 'aarav@taskflow.app');
});
afterAll(shutdown);
beforeEach(() => {
  queues._reset();
  _resetWorkers();
});

const mailQueue = async () => (await queues.snapshot()).find((q) => q.name === 'mail');
const msg = { to: 'a@b.co', subject: 'Hello', text: 'Hi' };

describe('job queue (inline runner)', () => {
  test('a mail transport that fails twice still delivers on the third attempt', async () => {
    startWorkers();
    let calls = 0;
    const delivered = [];
    const restore = setTransport({
      send: async (m) => {
        calls += 1;
        if (calls <= 2) throw new Error(`provider down (${calls})`);
        delivered.push(m);
      },
    });
    await queueMail(msg);
    await queues.idle();
    restore();
    const [job] = (await mailQueue()).jobs;
    expect(calls).toBe(3);
    expect(delivered).toHaveLength(1);
    expect(job).toMatchObject({ state: 'completed', attemptsMade: 3, attempts: 3, label: 'Hello' });
  });

  test('a job that keeps failing ends in the failed set after 3 attempts, with the reason', async () => {
    startWorkers();
    const restore = setTransport({ send: async () => { throw new Error('API key revoked'); } });
    await queueMail(msg);
    await queues.idle();
    restore();
    const q = await mailQueue();
    expect(q.counts).toMatchObject({ failed: 1, completed: 0 });
    expect(q.jobs[0]).toMatchObject({ state: 'failed', attemptsMade: 3, failedReason: 'API key revoked' });
  });

  test('backoff is exponential: a delayed job reports when it runs next', async () => {
    startWorkers();
    queueConfig.backoffMs = 200;
    const restore = setTransport({ send: async () => { throw new Error('nope'); } });
    await queueMail(msg);
    await new Promise((r) => setTimeout(r, 60));
    const first = (await mailQueue()).jobs[0];
    expect(first).toMatchObject({ state: 'delayed', attemptsMade: 1 });
    expect(first.nextRunAt - Date.now()).toBeGreaterThan(50);
    await queues.idle();
    restore();
    queueConfig.backoffMs = 5;
  });

  test('jobs wait without a worker and run once one is registered', async () => {
    await queueMail(msg);
    expect((await mailQueue()).counts.waiting).toBe(1);
    const before = sentLog.length;
    startWorkers();
    await queues.idle();
    expect(sentLog.length).toBe(before + 1);
    expect((await mailQueue()).counts).toMatchObject({ waiting: 0, completed: 1 });
  });

  test('only the newest 100 completed jobs are kept', async () => {
    startWorkers();
    for (let i = 0; i < 105; i += 1) await queues.enqueue('mail', 'mail:send', { ...msg, subject: `n${i}` });
    await queues.idle();
    expect((await mailQueue()).counts.completed).toBe(100);
  });

  test('sign-in codes and reset links are not kept after they are sent', async () => {
    startWorkers();
    await queueMail(msg, { sensitive: true });
    await queues.idle();
    expect((await mailQueue()).counts).toMatchObject({ completed: 0, failed: 0 });
  });

  test('every state change is announced to listeners (this feeds the job:update socket event)', async () => {
    startWorkers();
    const seen = [];
    const off = queues.onUpdate(({ queue, job }) => seen.push(`${queue}:${job.state}`));
    await queueMail(msg);
    await queues.idle();
    off();
    expect(seen).toEqual(['mail:waiting', 'mail:active', 'mail:completed']);
  });
});

describe('Jobs console API', () => {
  test('admin only: 401 signed out, 403 for a normal user', async () => {
    expect((await request(app).get('/api/admin/jobs')).status).toBe(401);
    expect((await aarav.get('/api/admin/jobs')).status).toBe(403);
    expect((await aarav.post('/api/admin/jobs/mail/1/retry')).status).toBe(403);
  });

  test('lists the four queues with counts and recent jobs', async () => {
    startWorkers();
    const restore = setTransport({ send: async () => { throw new Error('boom'); } });
    await queueMail(msg);
    await queues.idle();
    restore();
    const res = await admin.get('/api/admin/jobs');
    expect(res.status).toBe(200);
    expect(res.body.queues.map((q) => q.name)).toEqual(['mail', 'digest', 'ai', 'export']);
    const mail = res.body.queues[0];
    expect(mail.counts.failed).toBe(1);
    expect(mail.jobs[0]).toEqual(expect.objectContaining({ id: expect.any(String), name: 'mail:send', state: 'failed', attemptsMade: 3, failedReason: 'boom' }));
    expect(JSON.stringify(res.body)).not.toContain('a@b.co'); // no recipient addresses or bodies in the console
  });

  test('retry sends a failed job through again and it succeeds', async () => {
    startWorkers();
    let ok = false;
    const restore = setTransport({ send: async () => { if (!ok) throw new Error('key revoked'); } });
    await queueMail(msg);
    await queues.idle();
    const { id } = (await mailQueue()).jobs[0];
    ok = true; // the key was fixed
    const res = await admin.post(`/api/admin/jobs/mail/${id}/retry`);
    expect(res.body).toEqual({ ok: true });
    await queues.idle();
    restore();
    expect((await mailQueue()).jobs[0]).toMatchObject({ state: 'completed', attemptsMade: 1 });
  });

  test('retry rejects unknown queues, unknown jobs and jobs that did not fail', async () => {
    startWorkers();
    await queueMail(msg);
    await queues.idle();
    const { id } = (await mailQueue()).jobs[0];
    expect((await admin.post('/api/admin/jobs/nope/1/retry')).status).toBe(404);
    expect((await admin.post('/api/admin/jobs/mail/9999/retry')).status).toBe(404);
    expect((await admin.post(`/api/admin/jobs/mail/${id}/retry`)).status).toBe(409);
  });
});
