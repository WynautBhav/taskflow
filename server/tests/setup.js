import request from 'supertest';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { seed, DEMO_PASSWORD } from './fixtures/seedData.js';
import { cache } from '../src/services/cache.js';

process.env.NODE_ENV = 'test';

export async function boot() {
  await connectDB();
  const data = await seed({ quiet: true });
  cache._reset();
  return { app: createApp(), data };
}

export const shutdown = () => disconnectDB();

// Logs in and returns a supertest agent that keeps the session cookie.
export async function agentFor(app, email, password = DEMO_PASSWORD) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return agent;
}
