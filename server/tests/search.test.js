import supertest from 'supertest';
import { Task } from '../src/models/Task.js';
import { prefixScore } from '../src/controllers/searchController.js';
import { boot, shutdown, agentFor } from './setup.js';

let app;
let data;
let aarav;
let kabir;
let ishita;
let rohan;
beforeAll(async () => {
  ({ app, data } = await boot());
  [aarav, kabir, ishita, rohan] = await Promise.all(['aarav', 'kabir', 'ishita', 'rohan'].map((n) => agentFor(app, `${n}@taskflow.app`)));
});
afterAll(shutdown);

const find = (agent, q, extra = '') => agent.get(`/api/search?q=${encodeURIComponent(q)}${extra}`);
const titles = (res) => res.body.results.map((r) => r.task.title);
const festId = () => String(data.fest._id);
const make = async (body) => (await aarav.post(`/api/boards/${festId()}/tasks`).send(body)).body.task;

describe('GET /api/search', () => {
  test('needs a session and a query', async () => {
    expect((await supertest(app).get('/api/search?q=login')).status).toBe(401);
    expect((await aarav.get('/api/search')).status).toBe(400);
    expect((await aarav.get('/api/search?q=%20%20')).status).toBe(400);
    expect((await aarav.get(`/api/search?q=${'x'.repeat(81)}`)).status).toBe(400);
  });

  test('finds a seeded task by a word in its title, with board info and a score', async () => {
    const res = await find(kabir, 'login');
    expect(res.status).toBe(200);
    const hit = res.body.results.find((r) => r.task.title === 'Fix login redirect on slow networks');
    expect(hit).toBeTruthy();
    expect(hit.board).toMatchObject({ _id: festId(), key: 'FEST', name: 'Campus Fest App' });
    expect(hit.score).toBeGreaterThan(0);
  });

  test('a title match outranks a description match', async () => {
    const inTitle = await make({ title: 'Zanzibar launch plan', description: '' });
    const inDesc = await make({ title: 'Quarterly notes', description: 'Mentions the zanzibar launch somewhere in the body.' });
    const res = await find(aarav, 'zanzibar');
    expect(titles(res).slice(0, 2)).toEqual([inTitle.title, inDesc.title]);
    const [a, b] = res.body.results;
    expect(a.score).toBeGreaterThan(b.score);
  });

  test('a label match ranks between title and description', async () => {
    const byTitle = await make({ title: 'Quokka migration' });
    const byLabel = await make({ title: 'Habitat survey', labels: ['quokka'] });
    const byDesc = await make({ title: 'Field trip', description: 'We saw a quokka near the gate.' });
    expect(titles(await find(aarav, 'quokka'))).toEqual([byTitle.title, byLabel.title, byDesc.title]);
  });

  test('never returns tasks from a board the caller is not on (IDOR)', async () => {
    // Kabir is on the fest board only; this task lives on the portal board.
    const secret = data.portalTasks.find((t) => t.title === 'Placement stats dashboard');
    expect(titles(await find(ishita, 'placement stats'))).toContain(secret.title);
    for (const q of ['placement stats', 'placement', 'stats dashboard', 'dashbo', 'PLC-1', 'plc-5']) {
      const res = await find(kabir, q);
      expect(res.status).toBe(200);
      expect(res.body.results.filter((r) => String(r.task.board) === String(data.portal._id))).toEqual([]);
      expect(JSON.stringify(res.body)).not.toContain(String(secret._id));
    }
    // A viewer still sees their own board, and an unrelated user sees nothing at all.
    expect((await find(rohan, 'login')).body.results.length).toBeGreaterThan(0);
    const stranger = await supertest.agent(app).post('/api/auth/register').send({ name: 'No Boards', email: 'noboards@example.com', password: 'Passw0rd1' });
    expect(stranger.status).toBe(201);
    const agent = supertest.agent(app);
    await agent.post('/api/auth/login').send({ email: 'noboards@example.com', password: 'Passw0rd1' });
    expect((await find(agent, 'login')).body.results).toEqual([]);
  });

  test('membership is part of the query: a user removed from a board stops seeing its tasks at once', async () => {
    const t = await make({ title: 'Gladiolus planting schedule' });
    expect(titles(await find(kabir, 'gladiolus'))).toContain(t.title);
    await aarav.delete(`/api/boards/${festId()}/members/${data.kabir._id}`);
    expect(titles(await find(kabir, 'gladiolus'))).toEqual([]);
  });

  test('a half-typed word finds its task through the prefix fallback', async () => {
    const res = await find(ishita, 'dashbo');
    expect(titles(res)).toContain('Placement stats dashboard');
    expect(titles(await find(aarav, 'redir'))).toContain('Fix login redirect on slow networks');
  });

  test('a task reference like FEST-3 jumps to that task first', async () => {
    const task = data.festTasks.find((t) => t.number === 3);
    const res = await find(aarav, 'fest-3');
    expect(res.body.results[0].task._id).toBe(String(task._id));
    expect(res.body.results[0].score).toBe(100);
  });

  test('odd input is searched as plain words and never crashes', async () => {
    for (const q of ['a(b', '[x', '.*', '"quoted phrase"', '-login', 'login -redirect', '$where', '\\']) expect((await find(aarav, q)).status).toBe(200);
    // a leading minus means "not" to $text; here it is just a word
    expect(titles(await find(aarav, '-login'))).toContain('Fix login redirect on slow networks');
  });

  test('result tasks carry no internal fields', async () => {
    const mine = await make({ title: 'Wombat census', assignees: [String(data.aarav._id)] });
    await Task.updateOne({ _id: mine._id }, { $set: { 'reminders.dueSoonAt': new Date(), attachments: [{ url: 'https://x/y.png', name: 'y.png', size: 1, type: 'image/png', publicId: 'secret-id' }] } });
    const res = await find(aarav, 'wombat');
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('secret-id');
    expect(text).not.toContain('reminders');
    const hit = res.body.results.find((r) => r.task._id === mine._id);
    expect(hit.task.assignees[0]).toEqual(expect.objectContaining({ name: expect.any(String), hue: expect.any(Number) }));
    expect(Object.keys(hit.task.assignees[0]).sort()).toEqual(['_id', 'email', 'hue', 'id', 'name']);
  });

  test('limit caps the list', async () => {
    const res = await find(aarav, 'a', '&limit=3');
    expect(res.body.results.length).toBeLessThanOrEqual(3);
  });
});

describe('prefixScore', () => {
  const task = { title: 'Fix login redirect', labels: ['frontend'], description: 'The login page loops' };
  test('uses the same weights as the index and needs every word', () => {
    expect(prefixScore(task, ['login'])).toBe(11); // title 10 + description 1
    expect(prefixScore(task, ['front'])).toBe(5);
    expect(prefixScore(task, ['page'])).toBe(1);
    expect(prefixScore(task, ['login', 'redir'])).toBe(21);
    expect(prefixScore(task, ['login', 'zebra'])).toBe(0);
  });
  test('matches at the start of a word only', () => {
    expect(prefixScore(task, ['ogin'])).toBe(0);
  });
});
