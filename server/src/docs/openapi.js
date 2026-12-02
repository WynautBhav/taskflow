import { z } from 'zod';
import * as s from '../validators/schemas.js';

// OpenAPI 3.1 document for the whole API, built from the same zod schemas the validators use,
// so a request body described here is the request body the server accepts.
// One row per route in OPERATIONS. tests/docs.test.js compares this list with the real Express router stack.

const refTo = (name) => ({ $ref: `#/components/schemas/${name}` });
const ARRAY = (items) => ({ type: 'array', items });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const str = { type: 'string' };
const id = { type: 'string', pattern: '^[a-f\\d]{24}$' };
const date = { type: 'string', format: 'date-time' };
const nullable = (schema) => ({ anyOf: [schema, { type: 'null' }] });
const int = { type: 'integer' };

// ---------- request schemas that have no validator yet (features still being built) ----------
const objectId = s.idParams.shape.id;
const QUEUES = ['mail', 'digest', 'ai', 'export'];
const flowRange = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });
const cfdQuery = z.object({ days: z.coerce.number().int().min(1).max(90).optional().default(30) });
const forecastQuery = z.object({ remaining: z.coerce.number().int().min(1).max(500).optional(), days: z.coerce.number().int().min(1).max(60).optional() });
const depsBody = z.object({ blockedBy: z.array(objectId).max(20) });
const ruleBody = z.object({
  trigger: z.looseObject({ type: z.enum(['moved_to', 'label_added', 'due_within']) }),
  actions: z.array(z.looseObject({ type: z.string() })).min(1),
  enabled: z.boolean().optional(),
});
const ruleUpdate = ruleBody.partial();
const searchQuery = z.object({ q: z.string().trim().min(1).max(100) });
const otpVerify = z.object({ challengeId: objectId, code: z.string().regex(/^\d{6}$/, 'Codes are 6 digits') });
const forgotBody = z.object({ email: s.loginSchema.shape.email });
const resetBody = z.object({ token: z.string().min(20), password: s.registerSchema.shape.password });

// Path parameters, taken from the existing validators where they exist.
const PATH_PARAMS = {
  ...s.attachmentParams.shape,
  ...s.memberParams.shape,
  ...s.columnParams.shape,
  id: s.idParams.shape.id,
  ruleId: objectId,
  queue: z.enum(QUEUES),
  token: z.string().min(20),
};

// ---------- response components ----------
const COMPONENTS = {
  Error: obj({ message: str, errors: { type: 'object', additionalProperties: str } }, ['message']),
  User: obj(
    { _id: id, id, name: str, email: str, role: { type: 'string', enum: ['user', 'admin'] }, hue: int, createdAt: date, twoFactorEnabled: { type: 'boolean' } },
    ['_id', 'name', 'email'],
  ),
  Person: obj({ _id: id, id, name: str, email: str, hue: int }),
  Column: obj({ _id: id, name: str, color: str, isDone: { type: 'boolean' }, wipLimit: int }),
  Board: obj({
    _id: id,
    name: str,
    key: str,
    color: str,
    owner: id,
    inviteCode: str,
    members: ARRAY(obj({ user: id, role: { type: 'string', enum: ['owner', 'editor', 'viewer'] }, joinedAt: date })),
    columns: ARRAY(refTo('Column')),
    createdAt: date,
  }),
  Task: obj({
    _id: id,
    board: id,
    column: id,
    order: { type: 'number' },
    number: int,
    title: str,
    description: str,
    assignees: ARRAY(refTo('Person')),
    due: nullable(date),
    priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
    labels: ARRAY(str),
    checklist: ARRAY(obj({ _id: id, text: str, done: { type: 'boolean' } })),
    attachments: ARRAY(obj({ _id: id, url: str, name: str, size: int, type: str })),
    blockedBy: ARRAY(id),
    createdBy: refTo('Person'),
    completedAt: nullable(date),
    createdAt: date,
    updatedAt: date,
  }),
  Comment: obj({ _id: id, task: id, board: id, author: refTo('Person'), body: str, mentions: ARRAY(id), createdAt: date }),
  Activity: obj({
    _id: id,
    board: id,
    actor: refTo('Person'),
    verb: { type: 'string', enum: ['created', 'moved', 'completed', 'assigned', 'commented', 'updated', 'deleted', 'joined', 'automated'] },
    task: nullable(obj({ _id: id, title: str, number: int })),
    meta: { type: 'object' },
    createdAt: date,
  }),
  Notification: obj({
    _id: id,
    user: id,
    type: { type: 'string', enum: ['assigned', 'mentioned', 'due_soon', 'overdue'] },
    task: obj({ _id: id, title: str, number: int }),
    board: obj({ _id: id, name: str, key: str }),
    actor: nullable(refTo('Person')),
    read: { type: 'boolean' },
    createdAt: date,
  }),
  Transition: obj({ _id: id, board: id, task: id, fromCol: nullable(id), toCol: nullable(id), at: date, actor: nullable(id) }),
  Rule: obj({
    _id: id,
    board: id,
    trigger: { type: 'object', properties: { type: { type: 'string', enum: ['moved_to', 'label_added', 'due_within'] } }, required: ['type'], additionalProperties: true },
    actions: ARRAY({ type: 'object', properties: { type: str }, required: ['type'], additionalProperties: true }),
    enabled: { type: 'boolean' },
  }),
  Job: obj({ id: str, name: str, state: str, attemptsMade: int, failedReason: nullable(str), timestamp: int }),
};
const C = (name) => refTo(name);
const taskPage = obj({ tasks: ARRAY(C('Task')), page: int, pages: int, total: int });
const cacheInfo = obj({ status: { type: 'string', enum: ['HIT', 'MISS'] }, backend: str, hits: int, misses: int });
const count = obj({ columnId: id, name: str, color: str, count: int });

// ---------- the route table ----------
const OPERATIONS = [];
const group = (tag) => (method, path, summary, o = {}) => OPERATIONS.push({ tag, method, path, summary, auth: 'user', ...o });
const cacheHeader = { 'X-Cache': { description: 'HIT when served from the cache', schema: { type: 'string', enum: ['HIT', 'MISS'] } } };

const sys = group('System');
sys('get', '/api/health', 'Health check', { auth: 'public', ok: [200, obj({ ok: { type: 'boolean' }, cache: str, time: date })] });
sys('get', '/api/docs', 'Interactive API documentation (this page)', { auth: 'public', ok: [200, null, 'Swagger UI'] });
sys('get', '/api/docs.json', 'This OpenAPI document as JSON', { auth: 'public', ok: [200, { type: 'object' }] });

const auth = group('Auth');
auth('post', '/api/auth/register', 'Create an account and start a session', { auth: 'public', body: s.registerSchema, ok: [201, obj({ user: C('User') })], errors: [409, 429] });
auth('post', '/api/auth/login', 'Log in. With 2FA on it returns a challenge and sets no cookie', {
  auth: 'public',
  body: s.loginSchema,
  ok: [200, { oneOf: [obj({ user: C('User') }), obj({ needs2fa: { type: 'boolean', const: true }, challengeId: id })] }],
  errors: [429],
});
auth('post', '/api/auth/logout', 'End the session (clears the cookie)', { auth: 'public', ok: [204, null] });
auth('get', '/api/auth/me', 'The signed-in user', { ok: [200, obj({ user: C('User') })] });
auth('get', '/api/auth/socket-token', 'Two-minute token for the Socket.IO handshake', { ok: [200, obj({ token: str })] });
auth('post', '/api/auth/2fa/verify', 'Second step of login: check the emailed 6-digit code, then set the session cookie', {
  auth: 'public',
  body: otpVerify,
  ok: [200, obj({ user: C('User') })],
  errors: [429],
});
auth('post', '/api/auth/2fa/enable', 'Turn on email-code 2FA for the signed-in user', { ok: [200, obj({ user: C('User') })] });
auth('post', '/api/auth/2fa/disable', 'Turn off 2FA for the signed-in user', { ok: [200, obj({ user: C('User') })] });
auth('post', '/api/auth/forgot', 'Email a password reset link. Always 204, so accounts cannot be probed', { auth: 'public', body: forgotBody, ok: [204, null], errors: [429] });
auth('post', '/api/auth/reset', 'Set a new password with a single-use token (30 minute life)', { auth: 'public', body: resetBody, ok: [204, null], errors: [429] });

const boards = group('Boards');
boards('get', '/api/boards', 'Boards I belong to, with my role and task counts', {
  ok: [200, obj({ boards: ARRAY({ allOf: [C('Board'), obj({ myRole: str, taskCount: int, doneCount: int }, [])] }) })],
});
boards('post', '/api/boards', 'Create a board (the creator becomes owner)', { body: s.boardCreateSchema, ok: [201, obj({ board: C('Board') })] });
boards('post', '/api/boards/join', 'Join a board with its invite code (as editor)', { body: s.joinSchema, ok: [200, obj({ board: C('Board') })], errors: [404] });
boards('get', '/api/boards/{boardId}', 'One board', { ok: [200, obj({ board: C('Board'), myRole: str })] });
boards('patch', '/api/boards/{boardId}', 'Rename or recolour a board', { role: 'owner', body: s.boardUpdateSchema, ok: [200, obj({ board: C('Board') })] });
boards('delete', '/api/boards/{boardId}', 'Delete a board with its tasks, comments, activity, notifications and flow transitions', { role: 'owner', ok: [204, null] });
boards('post', '/api/boards/{boardId}/invite/rotate', 'Issue a new invite code', { role: 'owner', ok: [200, obj({ inviteCode: str })] });
boards('patch', '/api/boards/{boardId}/members/{userId}', 'Change a member role', { role: 'owner', body: s.memberRoleSchema, ok: [200, obj({ board: C('Board') })] });
boards('delete', '/api/boards/{boardId}/members/{userId}', 'Remove a member, or leave the board (not the owner)', { ok: [200, obj({ board: C('Board') })] });
boards('post', '/api/boards/{boardId}/columns', 'Add a column', { role: 'editor', body: s.columnCreateSchema, ok: [200, obj({ board: C('Board') })] });
boards('patch', '/api/boards/{boardId}/columns/{columnId}', 'Rename, recolour or set the WIP limit (0 = none)', { role: 'editor', body: s.columnUpdateSchema, ok: [200, obj({ board: C('Board') })] });
boards('delete', '/api/boards/{boardId}/columns/{columnId}', 'Delete an empty column (not the last one)', { role: 'editor', ok: [200, obj({ board: C('Board') })], errors: [409] });
boards('get', '/api/boards/{boardId}/dashboard', 'Board numbers: totals, by column, by priority, workload, 14-day burndown (cached 60 s)', {
  ok: [
    200,
    obj({
      total: int,
      open: int,
      done: int,
      overdue: int,
      dueSoon: int,
      doneThisWeek: int,
      byColumn: ARRAY(count),
      byPriority: ARRAY(obj({ priority: str, count: int })),
      workload: ARRAY(obj({ user: C('Person'), open: int, done: int })),
      burndown: ARRAY(obj({ day: str, open: int })),
      cache: cacheInfo,
    }),
    undefined,
    cacheHeader,
  ],
});
boards('get', '/api/boards/{boardId}/activity', 'Recent activity, newest first', { query: s.activityQuerySchema, ok: [200, obj({ activity: ARRAY(C('Activity')) })] });

const tasks = group('Tasks');
tasks('get', '/api/boards/{boardId}/tasks', 'List and filter tasks', { query: s.taskQuerySchema, ok: [200, taskPage] });
tasks('post', '/api/boards/{boardId}/tasks', 'Create a task', { role: 'editor', body: s.taskCreateSchema, ok: [201, obj({ task: C('Task') })] });
tasks('get', '/api/boards/{boardId}/tasks/{taskId}', 'A task with its comments and activity', { ok: [200, obj({ task: C('Task'), comments: ARRAY(C('Comment')), activity: ARRAY(C('Activity')) })] });
tasks('patch', '/api/boards/{boardId}/tasks/{taskId}', 'Edit a task', { role: 'editor', body: s.taskUpdateSchema, ok: [200, obj({ task: C('Task') })] });
tasks('post', '/api/boards/{boardId}/tasks/{taskId}/move', 'Move a task to a column and position', { role: 'editor', body: s.taskMoveSchema, ok: [200, obj({ task: C('Task') })] });
tasks('delete', '/api/boards/{boardId}/tasks/{taskId}', 'Delete a task', { role: 'editor', ok: [204, null] });
tasks('post', '/api/boards/{boardId}/tasks/{taskId}/comments', 'Comment on a task (@firstname mentions a member)', { role: 'editor', body: s.commentSchema, ok: [201, obj({ comment: C('Comment') })] });
tasks('post', '/api/boards/{boardId}/tasks/{taskId}/attachments', 'Attach a jpg, png, webp or pdf up to 5 MB', {
  role: 'editor',
  upload: true,
  ok: [200, obj({ task: C('Task') })],
  errors: [413, 429],
});
tasks('delete', '/api/boards/{boardId}/tasks/{taskId}/attachments/{attachmentId}', 'Remove an attachment', { role: 'editor', ok: [200, obj({ task: C('Task') })] });

const me = group('Me');
me('get', '/api/me/tasks', 'Open tasks assigned to me across my boards', {
  ok: [200, obj({ tasks: ARRAY({ allOf: [C('Task'), obj({ board: obj({ _id: id, name: str, key: str, color: str }) })] }) })],
});
me('get', '/api/notifications', 'My notifications and the unread count', { query: s.notificationQuerySchema, ok: [200, obj({ notifications: ARRAY(C('Notification')), unread: int })] });
me('post', '/api/notifications/read-all', 'Mark every notification read', { ok: [200, obj({ ok: { type: 'boolean' } })] });
me('patch', '/api/notifications/{id}/read', 'Mark one of my notifications read', { ok: [200, obj({ notification: C('Notification') })] });

const admin = group('Admin');
admin('get', '/api/admin/stats', 'Platform totals and 14-day signups (cached)', {
  auth: 'admin',
  ok: [200, obj({ users: int, boards: int, tasks: int, open: int, doneThisWeek: int, signups: ARRAY(obj({ day: str, n: int })), cache: cacheInfo })],
});
admin('get', '/api/admin/users', 'Search and page through users', {
  auth: 'admin',
  query: s.adminUsersQuery,
  ok: [200, obj({ users: ARRAY({ allOf: [C('User'), obj({ boards: int, lastActiveAt: nullable(date) }, [])] }), page: int, pages: int, total: int })],
});
admin('patch', '/api/admin/users/{id}/role', 'Change a user role (not your own)', { auth: 'admin', body: s.adminRoleSchema, ok: [200, obj({ user: C('User') })] });
admin('get', '/api/admin/boards', 'Every board with member and task counts', {
  auth: 'admin',
  ok: [200, obj({ boards: ARRAY(obj({ _id: id, name: str, key: str, color: str, members: int, taskCount: int })) })],
});
admin('get', '/api/admin/jobs', 'Background queues (mail, digest, ai, export) with their latest jobs', {
  tag: 'Jobs',
  auth: 'admin',
  ok: [200, obj({ queues: ARRAY(obj({ name: { type: 'string', enum: QUEUES }, counts: { type: 'object', additionalProperties: int }, jobs: ARRAY(C('Job')) })) })],
});
admin('post', '/api/admin/jobs/{queue}/{id}/retry', 'Retry a failed job', { tag: 'Jobs', auth: 'admin', ok: [200, obj({ ok: { type: 'boolean' } })] });

const flow = group('Flow');
flow('get', '/api/flow/{boardId}/transitions', 'Every column change in a time range (feeds exact replay)', { query: flowRange, ok: [200, obj({ transitions: ARRAY(C('Transition')) })] });
flow('get', '/api/flow/{boardId}/aging', 'Age in days of each open task, and the 85th-percentile cycle time (sle)', {
  ok: [200, obj({ aging: { type: 'object', additionalProperties: { type: 'number' } }, sle: nullable({ type: 'number' }) })],
});
flow('get', '/api/flow/{boardId}/cfd', 'Cumulative flow diagram: tasks per column per day (cached)', {
  query: cfdQuery,
  ok: [200, obj({ days: ARRAY(obj({ day: str, counts: { type: 'object', additionalProperties: int } })) }), undefined, cacheHeader],
});
flow('get', '/api/flow/{boardId}/cycle-time', 'Cycle time of finished tasks with p50, p85 and p95', {
  ok: [200, obj({ points: ARRAY(obj({ taskId: id, number: int, title: str, days: { type: 'number' }, completedAt: date })), p50: { type: 'number' }, p85: { type: 'number' }, p95: { type: 'number' } })],
});
flow('get', '/api/flow/{boardId}/forecast', 'Monte Carlo forecast (10,000 trials). ?remaining=N gives dates, ?days=N gives task counts', {
  query: forecastQuery,
  ok: [200, obj({ p50: str, p85: str, p95: str }, [])],
  errors: [422],
});

const deps = group('Dependencies');
deps('put', '/api/deps/{boardId}/tasks/{taskId}', 'Set the tasks that block this one. A cycle answers 409 with its path', {
  role: 'editor',
  body: depsBody,
  ok: [200, obj({ task: C('Task') })],
  errors: [409],
});
deps('get', '/api/deps/{boardId}/graph', 'Dependency graph with the critical path', {
  ok: [200, obj({ nodes: ARRAY({ type: 'object' }), edges: ARRAY({ type: 'object' }), criticalPath: ARRAY(id) })],
});

const rules = group('Automations');
rules('get', '/api/rules/{boardId}', 'Automation rules of a board', { ok: [200, obj({ rules: ARRAY(C('Rule')) })] });
rules('post', '/api/rules/{boardId}', 'Create a rule', { role: 'editor', body: ruleBody, ok: [201, obj({ rule: C('Rule') })] });
rules('patch', '/api/rules/{boardId}/{ruleId}', 'Edit or switch off a rule', { role: 'editor', body: ruleUpdate, ok: [200, obj({ rule: C('Rule') })] });
rules('delete', '/api/rules/{boardId}/{ruleId}', 'Delete a rule', { role: 'editor', ok: [204, null] });

const search = group('Search');
search('get', '/api/search', 'Ranked task search across the boards I belong to', {
  query: searchQuery,
  ok: [200, obj({ results: ARRAY(obj({ task: C('Task'), board: obj({ _id: id, name: str, key: str }), score: { type: 'number' } })) })],
});

const ai = group('AI');
ai('get', '/api/ai/status', 'Whether an AI key is set on this server', { auth: 'user', ok: [200, obj({ configured: { type: 'boolean' } })] });
ai('post', '/api/ai/{boardId}/standup/email', 'Queue the standup digest as an email to the signed-in user', {
  ok: [202, obj({ queued: { type: 'boolean' }, jobId: str })],
  errors: [429],
});
ai('post', '/api/ai/{boardId}/tasks/{taskId}/breakdown', 'Suggest about five checklist items. Nothing is saved until the user accepts', {
  role: 'editor',
  ok: [200, obj({ items: ARRAY(str) })],
  errors: [429, 502, 503],
});
ai('post', '/api/ai/{boardId}/plan', 'Plan my day: my open tasks on this board in the order to do them today. Optional note = my standup update. Nothing is saved', {
  body: s.planBody,
  ok: [200, obj({ ai: { type: 'boolean' }, summary: str, items: ARRAY(obj({ taskId: id, key: str, title: str, why: str, blocked: { type: 'boolean' } })) })],
  errors: [429],
});
ai('get', '/api/ai/{boardId}/standup', 'Done / doing / blocked in the last 24 hours (a plain digest when no AI key is set)', {
  ok: [200, obj({ done: ARRAY(str), doing: ARRAY(str), blocked: ARRAY(str), ai: { type: 'boolean' } })],
});

const share = group('Share');
share('post', '/api/share/{boardId}', 'Turn on the read-only share link. Returns a random 192-bit token (calling again keeps the same token)', { role: 'owner', ok: [200, obj({ token: str })] });
share('get', '/api/share/{boardId}', 'The current share token, or null when sharing is off', { role: 'owner', ok: [200, obj({ token: nullable(str) })] });
share('delete', '/api/share/{boardId}', 'Turn the share link off. The old link stops working at once', { role: 'owner', ok: [204, null] });
share('get', '/api/share/public/{token}', 'Public read-only view of a board. No sign-in. Assignees are initials only', {
  auth: 'public',
  ok: [
    200,
    obj({
      board: obj({ name: str, key: str, columns: ARRAY({ type: 'object' }) }),
      tasks: ARRAY(
        obj({ _id: id, number: int, title: str, column: id, priority: str, labels: ARRAY(str), dueDate: nullable(date), completedAt: nullable(date), assignees: ARRAY(str) }),
      ),
      updatedAt: date,
    }),
  ],
  errors: [404, 429],
});

const github = group('GitHub');
github('post', '/api/github/{boardId}/webhook', 'GitHub push webhook. Checks the HMAC in X-Hub-Signature-256, then moves cards named in commit messages (for example TF-12)', {
  auth: 'public',
  ok: [200, { oneOf: [obj({ moved: ARRAY(str), blocked: ARRAY(str) }), obj({ ok: { type: 'boolean' } })] }],
  errors: [401, 404],
});
github('get', '/api/github/{boardId}/config', 'Whether a webhook secret is set, and the path to paste into GitHub', { role: 'owner', ok: [200, obj({ connected: { type: 'boolean' }, webhookPath: str })] });
github('post', '/api/github/{boardId}/secret', 'Create or replace the webhook secret. Shown once in this response', { role: 'owner', ok: [200, obj({ secret: str })] });

export { OPERATIONS };

// ---------- generation ----------
const toJson = (schema, io = 'input') =>
  z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
    override: (ctx) => {
      if (ctx.zodSchema._zod.def.type === 'date') Object.assign(ctx.jsonSchema, { type: 'string', format: 'date-time' });
    },
  });
const clean = ({ $schema: _drop, ...rest }) => rest;

const errorBody = { 'application/json': { schema: C('Error') } };
const ERROR_TEXT = {
  400: 'Validation failed. `errors` maps each field to its message',
  401: 'Not signed in or the session expired',
  403: 'Not allowed for your role',
  404: 'Not found, or you are not a member of this board',
  409: 'Conflict with the current state',
  413: 'File too large',
  422: 'Not enough data yet. Body has `have` and `need`',
  429: 'Too many requests. Try again later',
  502: 'The AI model returned something unusable. Nothing was saved',
  503: 'Not configured on this server',
};

function parametersFor(op) {
  const out = [];
  for (const [, name] of op.path.matchAll(/\{(\w+)\}/g)) {
    const schema = PATH_PARAMS[name] ?? objectId;
    out.push({ name, in: 'path', required: true, schema: clean(toJson(schema)) });
  }
  if (op.query) {
    const json = clean(toJson(op.query));
    for (const [name, schema] of Object.entries(json.properties ?? {})) {
      out.push({ name, in: 'query', required: (json.required ?? []).includes(name), schema });
    }
  }
  return out;
}

function responsesFor(op) {
  const [status = 200, schema, description, headers] = op.ok ?? [200, null];
  const responses = {
    [status]: {
      description: description ?? (status === 204 ? 'No content' : status === 201 ? 'Created' : 'OK'),
      ...(headers ? { headers } : {}),
      ...(schema ? { content: { 'application/json': { schema } } } : {}),
    },
  };
  const codes = new Set(op.errors ?? []);
  if (op.body || op.query || op.upload) codes.add(400);
  if (op.auth !== 'public') codes.add(401);
  const scoped = op.path.includes('{boardId}');
  if (op.auth === 'admin' || op.role === 'editor' || op.role === 'owner') codes.add(403);
  if (scoped) {
    codes.add(403);
    codes.add(404);
  }
  for (const code of [...codes].sort()) responses[code] = { description: ERROR_TEXT[code], content: errorBody };
  return responses;
}

function operationFor(op) {
  const roleNote = op.role === 'owner' ? ' Board owner only.' : op.role === 'editor' ? ' Needs editor or owner on the board.' : op.auth === 'admin' ? ' Platform admin only.' : '';
  const parameters = parametersFor(op);
  return {
    tags: [op.tag],
    summary: op.summary,
    ...(roleNote ? { description: roleNote.trim() } : {}),
    operationId: `${op.method}${op.path.replace(/\{(\w+)\}/g, '_$1').replace(/[^\w]+/g, '_')}`,
    ...(parameters.length ? { parameters } : {}),
    ...(op.body ? { requestBody: { required: true, content: { 'application/json': { schema: clean(toJson(op.body)) } } } } : {}),
    ...(op.upload
      ? { requestBody: { required: true, content: { 'multipart/form-data': { schema: obj({ file: { type: 'string', format: 'binary' } }) } } } }
      : {}),
    ...(op.auth === 'public' ? { security: [] } : {}),
    responses: responsesFor(op),
  };
}

let memo;
export function buildOpenApi() {
  if (memo) return memo;
  const paths = {};
  for (const op of OPERATIONS) (paths[op.path] ??= {})[op.method] = operationFor(op);
  memo = {
    openapi: '3.1.0',
    info: {
      title: 'TaskFlow API',
      version: '1.0.0',
      description:
        'Boards, tasks and flow metrics for student teams. Sign in with `POST /api/auth/login`: the session is an httpOnly cookie (`tf_token`), so "Try it out" works in this page once you are logged in on the same site. ' +
        'Request bodies are generated from the server validators (zod), so they are the rules the server enforces.',
    },
    servers: [{ url: '/' }],
    tags: [...new Set(OPERATIONS.map((o) => o.tag))].map((name) => ({ name })),
    security: [{ cookieAuth: [] }],
    paths,
    components: {
      securitySchemes: { cookieAuth: { type: 'apiKey', in: 'cookie', name: 'tf_token' } },
      schemas: COMPONENTS,
    },
  };
  return memo;
}
