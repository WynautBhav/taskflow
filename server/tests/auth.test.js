import request from 'supertest';
import { User } from '../src/models/User.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
beforeAll(async () => ({ app } = await boot()));
afterAll(shutdown);

describe('auth', () => {
  test('register stores a bcrypt hash and sets an httpOnly cookie', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Test User', email: 'Test@Example.com', password: 'secret123' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('test@example.com');
    expect(res.body.user.passwordHash).toBeUndefined();
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/tf_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    const stored = await User.findOne({ email: 'test@example.com' }).select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);
  });

  test('duplicate email is 409', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Again', email: 'test@example.com', password: 'secret123' });
    expect(res.status).toBe(409);
  });

  test('weak password is rejected by server-side validation', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Weak', email: 'weak@example.com', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.errors.password).toMatch(/at least 8/);
  });

  test('wrong password gives one generic 401', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'aarav@taskflow.app', password: 'nope12345' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Email or password is incorrect');
  });

  test('me requires a session, logout clears it', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const agent = await agentFor(app, 'ishita@taskflow.app');
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.name).toBe('Ishita Rao');
    expect((await agent.post('/api/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  test('tampered token is rejected', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'tf_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.bad');
    expect(res.status).toBe(401);
  });
});
