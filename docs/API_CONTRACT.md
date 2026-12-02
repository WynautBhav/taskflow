# TaskFlow API contract (shared by server and client)

All JSON. Errors: `{ message, errors? }` with correct status codes (400 validation with `errors: {field: msg}`, 401, 403, 404, 409, 429).
Session: JWT in httpOnly cookie `tf_token`. Server runs on port 5050 locally. Every list item populated user = `{ _id, id, name, email, hue }`.
The signed-in user (`/auth/*` responses) is `{ _id, id, name, email, role, hue, createdAt, twoFactorEnabled }`.
A fresh server has **no boards and no tasks**: nothing is seeded at runtime. The only account that can exist at start is the optional admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (see Start-up).

## Roles
- Platform: `user` | `admin` (User.role).
- Board member: `owner` | `editor` | `viewer`. Viewers read only. Owner manages members, invite code, board settings, deletes board.
- Admin may READ any board (for support) but not write.

## Auth (unchanged from RoomieRun)
POST /api/auth/register {name,email,password} · POST /api/auth/login · POST /api/auth/logout · GET /api/auth/me → {user} · GET /api/auth/socket-token → {token}

## Boards
- GET /api/boards → `{ boards: [Board & { myRole, taskCount, doneCount }] }`
- POST /api/boards `{ name, key?, color? }` → `{ board }` creator = owner. Default columns: Backlog, To do, In progress, Review, Done (`isDone: true`).
- GET /api/boards/:boardId → `{ board, myRole }`
- PATCH /api/boards/:boardId `{ name?, color? }` (owner) → `{ board }`
- DELETE /api/boards/:boardId (owner) → 204 (deletes tasks, comments, activity, notifications, flow transitions)
- POST /api/boards/join `{ inviteCode }` → `{ board }` joins as editor
- POST /api/boards/:boardId/invite/rotate (owner) → `{ inviteCode }`
- PATCH /api/boards/:boardId/members/:userId `{ role: 'editor'|'viewer' }` (owner) → `{ board }`
- DELETE /api/boards/:boardId/members/:userId (owner, or self to leave; owner cannot leave) → `{ board }`
- POST /api/boards/:boardId/columns `{ name, color? }` (editor+) → `{ board }`
- PATCH /api/boards/:boardId/columns/:columnId `{ name?, color?, wipLimit? }` (editor+; `wipLimit` is an integer 0 to 99, 0 means no limit) → `{ board }`
- DELETE /api/boards/:boardId/columns/:columnId (editor+, 409 if it has tasks or is the last column) → `{ board }`

Board: `{ _id, name, key (2-5 uppercase), color (hex), owner, inviteCode, members: [{ user, role, joinedAt }], columns: [{ _id, name, color, isDone, wipLimit }], createdAt }`

## Tasks
Task: `{ _id, board, column (column _id), order (number), number (per-board sequence, shown as KEY-12), title, description, assignees: [user], due (ISO|null), priority: 'low'|'medium'|'high'|'urgent', labels: [string], checklist: [{ _id, text, done }], attachments: [{ _id, url, name, size, type }], blockedBy: [taskId] (same board, default []), createdBy: user, completedAt, createdAt, updatedAt }`

- GET /api/boards/:boardId/tasks?q&assignee&priority&label&column&due=overdue|today|week&page&limit → `{ tasks, page, pages, total }` (default limit 200, max 200; sorted column then order; `q` searches title/description case-insensitive)
- POST /api/boards/:boardId/tasks `{ title, description?, column?, assignees?, due?, priority?, labels? }` (editor+) → `{ task }` (201). Default column = first non-done column; order = last in column + 1024.
- GET /api/boards/:boardId/tasks/:taskId → `{ task, comments: [Comment], activity: [Activity] }`
- PATCH /api/boards/:boardId/tasks/:taskId `{ title?, description?, assignees?, due?, priority?, labels?, checklist? }` (editor+) → `{ task }`. Newly added assignees (not the actor) get an `assigned` notification. Assignees must be board members (400 otherwise).
- POST /api/boards/:boardId/tasks/:taskId/move `{ column, order }` (editor+) → `{ task }`. Into an `isDone` column sets completedAt = now; out of it clears it.
- DELETE /api/boards/:boardId/tasks/:taskId (editor+) → 204
- POST /api/boards/:boardId/tasks/:taskId/comments `{ body }` (editor+; 1-2000 chars) → `{ comment }` (201). `@firstname` (case-insensitive) of a board member creates `mentioned` notifications.
- POST /api/boards/:boardId/tasks/:taskId/attachments multipart field `file` (editor+; jpg/png/webp/pdf ≤5 MB, magic-byte sniffed, Cloudinary; uploadLimiter) → `{ task }`
- DELETE /api/boards/:boardId/tasks/:taskId/attachments/:attachmentId (editor+) → `{ task }`

Comment: `{ _id, task, board, author: user, body, mentions: [userId], createdAt }`
Activity: `{ _id, board, actor: user, verb: 'created'|'moved'|'completed'|'assigned'|'commented'|'updated'|'deleted'|'joined', task: { _id, title, number } | null, meta: {}, createdAt }`

## Dashboard, activity, my tasks
- GET /api/boards/:boardId/dashboard (member; cached 60 s in `board:<id>:dashboard`, invalidated on any task/board write; sets `X-Cache: HIT|MISS`) →
  `{ total, open, done, overdue, dueSoon (next 48h), doneThisWeek, byColumn: [{ columnId, name, color, count }], byPriority: [{ priority, count }], workload: [{ user, open, done }], burndown: [{ day: 'YYYY-MM-DD', open }] (last 14 days incl. today; open = created on/before day and not completed on/before day), cache: { status, backend, hits, misses } }`
- GET /api/boards/:boardId/activity?limit=30 → `{ activity }` newest first
- GET /api/me/tasks → `{ tasks }` assigned to me, not done, across my boards, each with `board: { _id, name, key, color }`, sorted by due (nulls last)

## Notifications
Notification: `{ _id, user, type: 'assigned'|'mentioned'|'due_soon'|'overdue', task: { _id, title, number }, board: { _id, name, key }, actor: user|null, read, createdAt }`
- GET /api/notifications?limit=30 → `{ notifications, unread }`
- PATCH /api/notifications/:id/read → `{ notification }` (own only; 404 otherwise)
- POST /api/notifications/read-all → `{ ok: true }`

## Admin (platform admin only)
- GET /api/admin/stats (cached) → `{ users, boards, tasks, open, doneThisWeek, signups: [{day,n}], cache }`
- GET /api/admin/users?q&page&limit → `{ users: [user & { role, boards, lastActiveAt }], page, pages, total }`
- PATCH /api/admin/users/:id/role `{ role }` (cannot change own role)
- GET /api/admin/boards → `{ boards: [{ _id, name, key, color, members, taskCount }] }`

## Socket.IO
Auth: `auth: { token }` from /api/auth/socket-token. On connect the socket joins `user:<userId>`.
Client → server:
- `board:join` (boardId, ack) → ack `{ ok, online }` (member check; leaves previous board room)
- `board:leave` (boardId)
- `cursor` `{ boardId, x, y }` (x,y normalised 0..1 over the board canvas) → server volatile-broadcasts to others in room: `cursor` `{ userId, name, hue, x, y }`
- `viewing` `{ boardId, taskId|null }` → broadcast to others: `viewing` `{ userId, name, hue, taskId }`
Server → room `board:<id>`:
- `presence` `{ online: [userId] }`
- `task:created` / `task:updated` / `task:moved` `{ task, actorId }` (task fully populated)
- `task:deleted` `{ taskId, actorId }`
- `comment:created` `{ taskId, comment }`
- `board:updated` `{ board }`
- `activity` `{ item }`
- on disconnect: `cursor:leave` `{ userId }`
Server → room `user:<id>`: `notification` `{ notification }`

## Start-up
- `ADMIN_EMAIL` + `ADMIN_PASSWORD` (+ optional `ADMIN_NAME`): on every start, if no user has that email, create it with role `admin`. The password must pass the register policy (8 to 72 chars, a letter and a number) or the server refuses to start; the error never repeats the value. If the user already exists it is only made `admin`; the password is never rewritten and never logged. No boards are created. With neither variable set nothing happens.

## Flow ledger and events (built in the foundation)
`Transition`: `{ _id, board, task, fromCol|null, toCol|null, at, actor|null }`, append-only, indexed `{ board, at }`. Column ids, not names. One row is written when a task is created (`fromCol` null), when it changes column (re-ordering inside a column writes nothing), and when it is deleted (`toCol` null). The `at` of a move into Done equals `completedAt`. Deleting a board deletes its rows.
In-process bus `services/events.js`: `events.on(type, fn)` / `events.emit(type, payload, depth = 0)`. Types `task:created`, `task:moved`, `task:deleted`; payload `{ board, task, fromCol, toCol, actor, at, transition }`. `depth` is 0 for a person's action and +1 for each automation hop (rules must not fire on depth >= 1). A listener that throws is logged and never fails the request.

## Planned endpoints (answer `501 { message, feature }` until built)
Each prefix is mounted now by a placeholder router (signed-in only unless noted), so the paths below are fixed. Board-scoped routes take `:boardId` right after the prefix and load the board with the same member check as `/api/boards/:boardId/...` (404 unknown board, 403 not a member). Shapes below come from the project brief; the ones marked *proposed* are not named there and may be adjusted by the feature that builds them.

### Flow (`/api/flow`)
- GET /api/flow/:boardId/transitions?from&to → `{ transitions: [Transition] }` (feeds exact replay; older tasks fall back to the estimate on the client)
- GET /api/flow/:boardId/aging → `{ aging: { [taskId]: ageDays }, sle }` (`sle` = 85th-percentile cycle time in days, or null without data)
- GET /api/flow/:boardId/cfd?days=30 → *proposed* `{ days: [{ day, counts: { [columnId]: n } }] }`; cached `board:<id>:flow`, `X-Cache: HIT|MISS`
- GET /api/flow/:boardId/cycle-time → *proposed* `{ points: [{ taskId, number, title, days, completedAt }], p50, p85, p95 }`
- GET /api/flow/:boardId/forecast?remaining=8 or ?days=5 → *proposed* `{ p50, p85, p95 }` dates, or `{ p50, p85, p95 }` task counts. 10,000 trials. `422 { message, have, need }` until at least 10 tasks finished across at least 5 days.

### Dependencies (`/api/deps`)
- PUT /api/deps/:boardId/tasks/:taskId `{ blockedBy: [taskId] }` (editor+) → `{ task }`. Tasks must be on the same board. A cycle answers `409 { message, cycle: [taskId...] }`.
- GET /api/deps/:boardId/graph → *proposed* `{ nodes, edges, criticalPath: [taskId] }` (longest chain, weighted by median cycle time).

### Rules (`/api/rules`)
- GET /api/rules/:boardId → `{ rules: [Rule] }`
- POST /api/rules/:boardId, PATCH /api/rules/:boardId/:ruleId, DELETE /api/rules/:boardId/:ruleId (owner or editor)
- `Rule`: `{ _id, board, trigger: { type: 'moved_to' | 'label_added' | 'due_within', ... }, actions: [...], enabled }`. Fired from the events bus; an action at depth >= 1 does not re-trigger. Activity verb `automated`.

### Search (`/api/search`)
- GET /api/search?q= → `{ results: [{ task, board: { _id, name, key }, score }] }`. Only boards the caller is a member of; ranked by text score (title 10, labels 5, description 1) with a prefix fallback.

### AI (`/api/ai`)
- POST /api/ai/:boardId/tasks/:taskId/breakdown (editor+) → `{ items: [string] }` (about 5 suggested checklist items; nothing is saved until the user accepts). `503` when `GEMINI_API_KEY` is unset, `502` when the model returns invalid JSON. 10 requests per hour per user.
- GET /api/ai/:boardId/standup → `{ done, doing, blocked, ai: boolean }` for the last 24 h; a deterministic digest from transitions when there is no key.

### Jobs (`/api/admin/jobs`, admin only: 401 signed out, 403 for a normal user)
- GET /api/admin/jobs → `{ queues: [{ name, counts, jobs: [{ id, name, state, attemptsMade, failedReason, timestamp }] }] }` for queues `mail`, `digest`, `ai`, `export`.
- POST /api/admin/jobs/:queue/:id/retry → `{ ok: true }`
- Socket: `job:update` to room `user:<adminId>`.

### Docs (`/api/docs`, public)
- GET /api/docs → interactive OpenAPI (Swagger UI) generated from the zod validators.

### Auth additions (in `/api/auth`, built with the jobs/auth feature)
- POST /api/auth/login → for a user with 2FA on: `200 { needs2fa: true, challengeId }` and **no cookie**; otherwise unchanged.
- POST /api/auth/2fa/verify `{ challengeId, code }` → `{ user }` and sets the cookie. Codes are 6 digits, expire after 10 minutes, at most 5 attempts (then `429`). Rate limited by `otpLimiter`.
- POST /api/auth/2fa/enable and /api/auth/2fa/disable (signed in) → `{ user }`
- POST /api/auth/forgot `{ email }` → `204` always (no account probing); POST /api/auth/reset `{ token, password }` → `204`. The token is stored as a SHA-256 hash, expires after 30 minutes and works once.
