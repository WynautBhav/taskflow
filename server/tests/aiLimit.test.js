import { env } from '../src/config/env.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
const realFetch = globalThis.fetch;
beforeAll(async () => {
  ({ app, data } = await boot());
  env.ai.geminiApiKey = 'test-key';
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"items":["a step"]}' }] } }] }) });
});
afterAll(async () => {
  globalThis.fetch = realFetch;
  env.ai.geminiApiKey = '';
  await shutdown();
});

test('10 AI breakdowns an hour per user, the 11th is 429, and another user is unaffected', async () => {
  const aarav = await agentFor(app, 'aarav@taskflow.app');
  const kabir = await agentFor(app, 'kabir@taskflow.app');
  const url = `/api/ai/${data.fest._id}/tasks/${data.festTasks[0]._id}/breakdown`;
  const statuses = [];
  for (let i = 0; i < 11; i += 1) statuses.push((await aarav.post(url)).status);
  expect(statuses).toEqual([...Array(10).fill(200), 429]);
  expect((await kabir.post(url)).status).toBe(200);
});

test('a missing key answers 503 without using up the budget', async () => {
  env.ai.geminiApiKey = '';
  const ishita = await agentFor(app, 'ishita@taskflow.app');
  const url = `/api/ai/${data.fest._id}/tasks/${data.festTasks[0]._id}/breakdown`;
  for (let i = 0; i < 12; i += 1) expect((await ishita.post(url)).status).toBe(503);
  env.ai.geminiApiKey = 'test-key';
  expect((await ishita.post(url)).status).toBe(200);
});
