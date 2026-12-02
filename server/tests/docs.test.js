import fs from 'node:fs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { buildOpenApi, OPERATIONS } from '../src/docs/openapi.js';
import { createRequestLog } from '../src/middleware/requestLog.js';
import express from 'express';

const app = createApp();
const spec = buildOpenApi();
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

// "/api/boards/:boardId/tasks" and "/api/boards/{id}/tasks" both become "/api/boards/{}/tasks".
const shape = (p) => p.replace(/\/+$/, '').replace(/:\w+|\{\w+\}/g, '{}') || '/';
const join = (a, b) => `${a}/${b}`.replace(/\/+/g, '/');

// Every real route in the Express router stack, as "METHOD /shape".
function liveRoutes() {
  const out = new Set();
  const walk = (stack, prefix) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const m of Object.keys(layer.route.methods)) if (METHODS.includes(m)) out.add(`${m.toUpperCase()} ${shape(join(prefix, layer.route.path))}`);
      } else if (layer.handle?.stack) {
        for (const mount of [layer.rawPath].flat()) if (typeof mount === 'string') walk(layer.handle.stack, join(prefix, mount));
      }
    }
  };
  walk(app.router.stack, '/');
  return out;
}

const documented = new Set(
  Object.entries(spec.paths).flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${shape(path)}`)),
);

// Features whose router is still a 501 placeholder: documented from the contract, not in the stack yet.
const PLANNED = ['/api/flow', '/api/deps', '/api/rules', '/api/search', '/api/ai', '/api/admin/jobs', '/api/auth/2fa', '/api/auth/forgot', '/api/auth/reset'];

describe('OpenAPI document', () => {
  test('is a well-formed 3.1 document: unique ids, resolvable refs, every path param declared', () => {
    expect(spec.openapi).toBe('3.1.0');
    const ids = new Set();
    for (const [path, ops] of Object.entries(spec.paths)) {
      for (const [method, op] of Object.entries(ops)) {
        expect(METHODS).toContain(method);
        expect(ids.has(op.operationId)).toBe(false);
        ids.add(op.operationId);
        expect(Object.keys(op.responses).length).toBeGreaterThan(0);
        const declared = (op.parameters ?? []).filter((p) => p.in === 'path').map((p) => p.name);
        expect(declared.sort()).toEqual([...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort());
      }
    }
    const refs = [...JSON.stringify(spec).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(20);
    for (const name of refs) expect(spec.components.schemas[name]).toBeDefined();
    expect(JSON.stringify(spec)).not.toContain('"$schema"');
  });

  test('request bodies come from the zod validators (same limits the server enforces)', () => {
    const body = spec.paths['/api/auth/register'].post.requestBody.content['application/json'].schema;
    expect(body.required).toEqual(['name', 'email', 'password']);
    expect(body.properties.password.minLength).toBe(8);
    expect(body.properties.password.maxLength).toBe(72);
    const query = spec.paths['/api/boards/{boardId}/tasks'].get.parameters.filter((p) => p.in === 'query').map((p) => p.name);
    expect(query).toEqual(expect.arrayContaining(['q', 'assignee', 'priority', 'label', 'column', 'due', 'page', 'limit']));
    const move = spec.paths['/api/boards/{boardId}/tasks/{taskId}/move'].post;
    expect(move.requestBody.content['application/json'].schema.required).toEqual(['column', 'order']);
  });

  test('every real route in the Express router stack is documented', () => {
    const live = liveRoutes();
    expect(live.size).toBeGreaterThan(30);
    const missing = [...live].filter((r) => !documented.has(r));
    expect(missing).toEqual([]);
  });

  test('every documented route exists, unless its feature is still a 501 placeholder', () => {
    const live = liveRoutes();
    const builtPrefixes = PLANNED.filter((p) => [...live].some((r) => r.split(' ')[1].startsWith(shape(p))));
    const phantom = [...documented].filter((r) => {
      if (live.has(r)) return false;
      const path = r.split(' ')[1];
      const planned = PLANNED.find((p) => path.startsWith(shape(p)));
      return !planned || builtPrefixes.includes(planned);
    });
    expect(phantom).toEqual([]);
  });

  test('every endpoint named in docs/API_CONTRACT.md is documented', () => {
    const text = fs.readFileSync(new URL('../../docs/API_CONTRACT.md', import.meta.url), 'utf8');
    const found = new Set();
    for (const line of text.split('\n')) {
      let verb;
      for (const m of line.matchAll(/(?:\b(GET|POST|PATCH|PUT|DELETE)\s+|\band\s+)(\/api\/[^\s`,)?]+)/g)) {
        verb = m[1] ?? verb;
        if (verb) found.add(`${verb} ${shape(m[2].replace(/[.·]+$/, ''))}`);
      }
    }
    expect(found.size).toBeGreaterThan(50);
    expect([...found].filter((r) => !documented.has(r))).toEqual([]);
  });

  test('the table has no duplicate rows', () => {
    expect(new Set(OPERATIONS.map((o) => `${o.method} ${o.path}`)).size).toBe(OPERATIONS.length);
  });
});

describe('docs endpoints', () => {
  test('GET /api/docs.json returns the document', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body.openapi).toBe('3.1.0');
    expect(Object.keys(res.body.paths).length).toBe(Object.keys(spec.paths).length);
  });

  test('GET /api/docs serves Swagger UI at a trailing slash and redirects without one', async () => {
    const bare = await request(app).get('/api/docs');
    expect([301, 302]).toContain(bare.status);
    expect(bare.headers.location).toBe('/api/docs/');
    const page = await request(app).get('/api/docs/');
    expect(page.status).toBe(200);
    expect(page.text).toContain('swagger-ui');
    expect((await request(app).get('/api/docs/swagger-ui-init.js')).status).toBe(200);
  });

  test('docs are public: no login needed', async () => {
    expect((await request(app).get('/api/docs.json')).status).toBe(200);
  });
});

describe('request log', () => {
  const run = async (headers = {}, status = 200, url = '/x?token=secret') => {
    const lines = [];
    const log = Object.fromEntries(['debug', 'info', 'warn', 'error'].map((l) => [l, (entry) => lines.push({ level: l, ...entry })]));
    const a = express();
    a.use(createRequestLog(log));
    a.get('/x', (_req, res) => res.status(status).json({}));
    const res = await request(a).get(url).set(headers);
    await new Promise((r) => setTimeout(r, 20));
    return { res, lines };
  };

  test('adds a request id header and logs one line without the query string', async () => {
    const { res, lines } = await run();
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 'info', method: 'GET', path: '/x', status: 200, reqId: res.headers['x-request-id'] });
    expect(JSON.stringify(lines[0])).not.toContain('secret');
  });

  test('keeps a sane incoming id and replaces a hostile one', async () => {
    expect((await run({ 'X-Request-Id': 'trace-12345678' })).res.headers['x-request-id']).toBe('trace-12345678');
    const bad = await run({ 'X-Request-Id': 'a b\tc<script>' });
    expect(bad.res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('uses warn for 4xx and error for 5xx', async () => {
    expect((await run({}, 404)).lines[0].level).toBe('warn');
    expect((await run({}, 500)).lines[0].level).toBe('error');
  });
});
