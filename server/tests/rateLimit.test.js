import request from 'supertest';
import { boot, shutdown } from './setup.js';

let app;
beforeAll(async () => ({ app } = await boot()));
afterAll(shutdown);

test('6th failed login in 15 minutes gets HTTP 429 with a message', async () => {
  const codes = [];
  for (let i = 0; i < 6; i += 1) {
    const res = await request(app).post('/api/auth/login').send({ email: 'aarav@taskflow.app', password: 'wrongpass1' });
    codes.push(res.status);
    if (res.status === 429) {
      expect(res.body.message).toMatch(/Too many login attempts/);
      expect(res.headers['retry-after'] || res.headers.ratelimit).toBeDefined();
    }
  }
  expect(codes).toEqual([401, 401, 401, 401, 401, 429]);
});
