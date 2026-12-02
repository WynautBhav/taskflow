import crypto from 'node:crypto';
import request from 'supertest';
import { ResetToken } from '../src/models/ResetToken.js';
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

const EMAIL = 'rohan@taskflow.app';
const SPARE = ['meera', 'ishita', 'aarav', 'kabir'].map((n) => `${n}@taskflow.app`); // each address allows 5 requests / 15 min
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const waitFor = async (fn) => {
  for (let i = 0; i < 100; i += 1) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timed out');
};

// Asks for a link and pulls the token out of the email.
async function requestToken(email = EMAIL) {
  const before = sentLog.length;
  expect((await request(app).post('/api/auth/forgot').send({ email })).status).toBe(204);
  await waitFor(() => sentLog.length > before);
  const mail = sentLog.at(-1);
  expect(mail.to).toBe(email);
  return /reset=([a-f\d]{64})/.exec(mail.text)[1];
}

describe('forgot and reset password', () => {
  test('forgot answers 204 for known and unknown emails alike, and only a known one gets mail', async () => {
    const before = sentLog.length;
    const unknown = await request(app).post('/api/auth/forgot').send({ email: 'nobody@nowhere.co' });
    expect(unknown.status).toBe(204);
    expect(unknown.text).toBe('');
    await queues.idle();
    await new Promise((r) => setTimeout(r, 50));
    expect(sentLog.length).toBe(before);
    await requestToken();
  });

  test('the database stores only the SHA-256 hash, which expires in 30 minutes', async () => {
    const token = await requestToken();
    const row = await ResetToken.findOne({ tokenHash: sha(token) });
    expect(row).not.toBeNull();
    expect(await ResetToken.countDocuments({ tokenHash: token })).toBe(0);
    const left = row.expiresAt.getTime() - Date.now();
    expect(left).toBeLessThanOrEqual(30 * 60 * 1000);
    expect(left).toBeGreaterThan(29 * 60 * 1000);
  });

  test('a token works once only, and the new password is what signs in afterwards', async () => {
    const token = await requestToken();
    const first = await request(app).post('/api/auth/reset').send({ token, password: 'Fresh-pass9' });
    expect(first.status).toBe(204);
    const second = await request(app).post('/api/auth/reset').send({ token, password: 'Another-pass9' });
    expect(second.status).toBe(400);
    expect((await request(app).post('/api/auth/login').send({ email: EMAIL, password: DEMO_PASSWORD })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email: EMAIL, password: 'Fresh-pass9' })).status).toBe(200);
    expect((await User.findOne({ email: EMAIL }).select('+passwordHash')).passwordHash).toMatch(/^\$2[aby]\$12\$/);
  });

  test('an expired token is refused', async () => {
    const token = await requestToken();
    await ResetToken.updateOne({ tokenHash: sha(token) }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).post('/api/auth/reset').send({ token, password: 'Fresh-pass9' })).status).toBe(400);
  });

  test('a new request replaces the older link', async () => {
    const old = await requestToken(SPARE[0]);
    const fresh = await requestToken(SPARE[0]);
    expect((await request(app).post('/api/auth/reset').send({ token: old, password: 'Fresh-pass9' })).status).toBe(400);
    expect((await request(app).post('/api/auth/reset').send({ token: fresh, password: 'Fresh-pass9' })).status).toBe(204);
  });

  test('the password policy and token format are enforced, and a guessed token fails', async () => {
    const token = await requestToken(SPARE[1]);
    const weak = await request(app).post('/api/auth/reset').send({ token, password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.errors.password).toMatch(/at least 8/);
    expect((await request(app).post('/api/auth/reset').send({ token: 'abc', password: 'Fresh-pass9' })).status).toBe(400);
    expect((await request(app).post('/api/auth/reset').send({ token: 'a'.repeat(64), password: 'Fresh-pass9' })).status).toBe(400);
    // the weak attempt did not burn the token
    expect((await request(app).post('/api/auth/reset').send({ token, password: 'Fresh-pass9' })).status).toBe(204);
  });

  test('resetting the password also cancels a pending sign-in code', async () => {
    await User.updateOne({ email: EMAIL }, { twoFactorEnabled: true });
    const login = await request(app).post('/api/auth/login').send({ email: EMAIL, password: 'Fresh-pass9' });
    expect(login.body.needs2fa).toBe(true);
    const token = await requestToken();
    await request(app).post('/api/auth/reset').send({ token, password: 'Newest-pass9' });
    const code = /(\d{6})/.exec(sentLog.find((m) => m.subject === 'Your TaskFlow sign-in code').text)[1];
    expect((await request(app).post('/api/auth/2fa/verify').send({ challengeId: login.body.challengeId, code })).status).toBe(401);
  });

  test('forgot is rate limited so it cannot be used to flood an inbox', async () => {
    const codes = [];
    for (let i = 0; i < 6; i += 1) codes.push((await request(app).post('/api/auth/forgot').send({ email: 'x@y.co' })).status);
    expect(codes).toEqual([204, 204, 204, 204, 204, 429]);
    // the cap is per address: another inbox is not affected
    expect((await request(app).post('/api/auth/forgot').send({ email: 'z@y.co' })).status).toBe(204);
  });
});
