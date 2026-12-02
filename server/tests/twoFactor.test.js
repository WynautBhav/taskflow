import request from 'supertest';
import { OtpChallenge } from '../src/models/OtpChallenge.js';
import { User } from '../src/models/User.js';
import { sentLog } from '../src/services/mailer.js';
import { queues } from '../src/services/queue.js';
import { startWorkers } from '../src/jobs/workers/index.js';
import { boot, shutdown } from './setup.js';
import { DEMO_PASSWORD } from './fixtures/seedData.js';

let app;
beforeAll(async () => {
  ({ app } = await boot());
  startWorkers();
});
afterAll(shutdown);

const EMAIL = 'kabir@taskflow.app';
const login = (email = EMAIL, password = DEMO_PASSWORD) => request(app).post('/api/auth/login').send({ email, password });
const hasCookie = (res) => (res.headers['set-cookie'] || []).some((c) => c.startsWith('tf_token='));

// The latest sign-in code is in the (log-only) mail transport.
async function lastCode() {
  await queues.idle();
  const mail = [...sentLog].reverse().find((m) => m.subject === 'Your TaskFlow sign-in code');
  return /(\d{6})/.exec(mail.text)[1];
}

// A fully signed-in agent for a user who has 2FA on: password, then the emailed code.
async function signedIn() {
  const agent = request.agent(app);
  const { body } = await agent.post('/api/auth/login').send({ email: EMAIL, password: DEMO_PASSWORD });
  await agent.post('/api/auth/2fa/verify').send({ challengeId: body.challengeId, code: await lastCode() });
  return agent;
}

describe('email 2FA', () => {
  test('enabling needs the password, then the user shows twoFactorEnabled', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: EMAIL, password: DEMO_PASSWORD });
    expect((await agent.post('/api/auth/2fa/enable').send({ password: 'wrong-pass1' })).status).toBe(401);
    expect((await agent.post('/api/auth/2fa/enable').send({})).status).toBe(400);
    expect((await request(app).post('/api/auth/2fa/enable').send({ password: DEMO_PASSWORD })).status).toBe(401);
    const res = await agent.post('/api/auth/2fa/enable').send({ password: DEMO_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.twoFactorEnabled).toBe(true);
    expect((await agent.get('/api/auth/me')).body.user.twoFactorEnabled).toBe(true);
  });

  test('login with 2FA on returns needs2fa and sets NO cookie', async () => {
    const res = await login();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ needs2fa: true, challengeId: expect.stringMatching(/^[a-f\d]{24}$/) });
    expect(hasCookie(res)).toBe(false);
    expect(res.body.user).toBeUndefined();
    expect((await request(app).get('/api/auth/me').set('Cookie', res.headers['set-cookie'] || [])).status).toBe(401);
  });

  test('the code is emailed through the queue, and only its bcrypt hash is stored', async () => {
    const { challengeId } = (await login()).body;
    const code = await lastCode();
    expect(code).toMatch(/^\d{6}$/);
    const row = await OtpChallenge.findById(challengeId);
    expect(row.codeHash).toMatch(/^\$2[aby]\$/);
    expect(row.codeHash).not.toContain(code);
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(10 * 60 * 1000);
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60 * 1000);
  });

  test('the right code signs in, sets the cookie, and cannot be used twice', async () => {
    const { challengeId } = (await login()).body;
    const code = await lastCode();
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/2fa/verify').send({ challengeId, code });
    expect(res.status).toBe(200);
    expect(hasCookie(res)).toBe(true);
    expect(res.body.user.email).toBe(EMAIL);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    const again = await request(app).post('/api/auth/2fa/verify').send({ challengeId, code });
    expect(again.status).toBe(401);
    expect(hasCookie(again)).toBe(false);
  });

  test('an expired code fails even when it is correct', async () => {
    const { challengeId } = (await login()).body;
    const code = await lastCode();
    await OtpChallenge.updateOne({ _id: challengeId }, { expiresAt: new Date(Date.now() - 1000) });
    const res = await request(app).post('/api/auth/2fa/verify').send({ challengeId, code });
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/expired/);
    expect(hasCookie(res)).toBe(false);
  });

  test('five wrong codes are 401, the 6th attempt locks the challenge with 429, even for the right code', async () => {
    const { challengeId } = (await login()).body;
    const code = await lastCode();
    const wrong = code === '000000' ? '111111' : '000000';
    const statuses = [];
    for (let i = 0; i < 5; i += 1) statuses.push((await request(app).post('/api/auth/2fa/verify').send({ challengeId, code: wrong })).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401]);
    const locked = await request(app).post('/api/auth/2fa/verify').send({ challengeId, code });
    expect(locked.status).toBe(429);
    expect(hasCookie(locked)).toBe(false);
  });

  test('parallel guesses cannot beat the attempt limit', async () => {
    const { challengeId } = (await login()).body;
    const code = await lastCode();
    const wrong = code === '123456' ? '654321' : '123456';
    await Promise.all(Array.from({ length: 8 }, () => request(app).post('/api/auth/2fa/verify').send({ challengeId, code: wrong })));
    expect((await OtpChallenge.findById(challengeId)).attempts).toBe(5);
  });

  test('a new login replaces the old challenge', async () => {
    const first = (await login()).body.challengeId;
    const second = (await login()).body.challengeId;
    expect(first).not.toBe(second);
    expect(await OtpChallenge.countDocuments({ _id: first })).toBe(0);
  });

  test('bad input is a 400, a wrong password never reaches the code step', async () => {
    expect((await request(app).post('/api/auth/2fa/verify').send({ challengeId: 'x', code: '123456' })).status).toBe(400);
    expect((await request(app).post('/api/auth/2fa/verify').send({ challengeId: '0'.repeat(24), code: 'abcdef' })).status).toBe(400);
    expect((await request(app).post('/api/auth/2fa/verify').send({ challengeId: '0'.repeat(24), code: '123456' })).status).toBe(401);
    const bad = await login(EMAIL, 'nope-nope1');
    expect(bad.status).toBe(401);
    expect(bad.body.needs2fa).toBeUndefined();
  });

  test('disabling needs the password and returns login to one step', async () => {
    const agent = await signedIn();
    expect((await agent.post('/api/auth/2fa/disable').send({ password: 'wrong-pass1' })).status).toBe(401);
    const res = await agent.post('/api/auth/2fa/disable').send({ password: DEMO_PASSWORD });
    expect(res.body.user.twoFactorEnabled).toBe(false);
    expect((await User.findOne({ email: EMAIL })).twoFactorEnabled).toBe(false);
    const next = await login();
    expect(next.body.user.email).toBe(EMAIL);
    expect(hasCookie(next)).toBe(true);
  });
});
