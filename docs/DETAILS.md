# TaskFlow: full technical details


> The short overview is in the [README](../README.md). This file keeps every detail: all API routes, socket events, each feature in depth, and the full setup and deployment notes. Parts written before the no-demo-data change may still mention seeded demo accounts; the README is current.
Boards, tasks and deadlines that your whole team sees move live.

Course project for **CS1237 Full Stack Application Development**. A MERN app (MongoDB, Express, React, Node) with real-time collaboration, caching, rate limiting, scheduled reminders, cloud file uploads, dashboards and automated tests.

| | |
|---|---|
| GitHub | https://github.com/WynautBhav/taskflow |
| Live frontend | TODO(team): paste the Vercel URL, for example `https://taskflow-xxxx.vercel.app` |
| Live backend | TODO(team): paste the Render URL. `client/vercel.json` expects `https://taskflow-api.onrender.com`. Health check: `<url>/api/health` |
| Slides (PDF) | [docs/slides.pdf](docs/slides.pdf) |
| API contract | [docs/API_CONTRACT.md](docs/API_CONTRACT.md) |
| Team split and viva notes | [docs/TEAM.md](docs/TEAM.md) |

## The problem

Student teams run a project from chat messages and spreadsheets. Nobody can see who is working on what, deadlines slip, and "did you finish that?" becomes a daily question.

TaskFlow gives a team one shared board. Cards move between columns, deadlines are tracked, and everyone sees changes the moment they happen. You can see teammates' cursors, who is online, and who has a task open. The app reminds people before a deadline and when it is missed.

**Users**

- **Team members** work on boards. On each board they are an owner, an editor or a viewer.
- **Platform admins** look after the whole service: they see usage numbers and manage user roles. They can read any board but cannot change it.

## Team

| Member | Roll no. | GitHub | Part | Contribution |
|---|---|---|---|---|
| TODO(team): Member A name | TODO(team) | TODO(team): @handle | A: Server core | Models, auth, RBAC middleware, validation, error handling, tests |
| TODO(team): Member B name | TODO(team) | TODO(team): @handle | B: Real-time and advanced | Sockets, notifications, cron, cache, rate limits, uploads, dashboard aggregation, deployment |
| TODO(team): Member C name | TODO(team) | TODO(team): @handle | C: Client | Routing and guards, state, drag and drop, quick-add parser, design |

Details, owned files and viva questions are in [docs/TEAM.md](docs/TEAM.md).

## Features

- Register, log in and log out. Passwords are hashed. The session is an httpOnly cookie.
- Boards with an invite code. Joining with a code makes you an editor.
- Three board roles (owner, editor, viewer) and two platform roles (user, admin).
- Kanban board with drag and drop between columns. Default columns: Backlog, To do, In progress, Review, Done. Owners and editors can add, rename and delete columns, and set a work limit per column.
- Board replay, undo for moves and deletes, column work limits, a focus filter, live "is typing" and a keyboard shortcut sheet (see advanced feature 9).
- Tasks with title, description, assignees, due date, priority, labels, a checklist, file attachments and comments.
- `@name` in a comment notifies that board member.
- Task keys like `FEST-12`, numbered per board.
- Search and filters on the task list: text, assignee, priority, label, column, due (overdue, today, week), with pages.
- Calendar tab: tasks on a month grid by due date. Editors drag a task to another day to reschedule it.
- Dashboard tab: KPIs, a 14-day burndown, workload per person, tasks by column and by priority, and a recent activity feed.
- My tasks page: your open tasks across all boards, soonest due first.
- Notification bell: assigned, mentioned, due soon, overdue. Delivered live.
- Admin page: platform totals, a 30-day sign-up chart, user search with role change, and a list of all boards.
- Loading skeletons, empty states and error states with a retry button. Works from 390 px phones to desktop.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router 7, Tailwind CSS 4, Radix UI primitives |
| Client state | Zustand (session and live state), TanStack Query (server data) |
| Forms | react-hook-form with zod |
| Drag and drop | @dnd-kit (pointer and keyboard) |
| Charts | Recharts |
| Backend | Node 20+, Express 5, Mongoose 9 |
| Database | MongoDB (Atlas in production, in-memory MongoDB locally) |
| Auth and security | bcryptjs, jsonwebtoken, helmet, cors, zod, express-rate-limit |
| Real-time | Socket.IO |
| Advanced services | Redis (ioredis, Upstash), Cloudinary, node-cron, Nodemailer |
| Testing | Jest and Supertest |
| Hosting | Vercel (client), Render (API), MongoDB Atlas, Upstash Redis, Cloudinary |

The advanced features are described in [Advanced features](#advanced-features).

## Architecture

```mermaid
flowchart LR
  B["Browser"]
  subgraph V["Vercel"]
    SPA["React SPA<br/>(Vite build)"]
    RW["/api/* rewrite"]
  end
  subgraph R["Render"]
    API["Express API<br/>Socket.IO<br/>node-cron"]
  end
  DB[("MongoDB Atlas")]
  RD[("Upstash Redis<br/>cache and rate limits")]
  CL["Cloudinary<br/>file storage"]
  SM["SMTP mail<br/>(optional)"]

  B -->|"page load"| SPA
  B -->|"REST /api/*<br/>cookie sent to Vercel"| RW
  RW -->|"proxied"| API
  B -.->|"WebSocket<br/>2-minute socket token"| API
  API --> DB
  API --> RD
  API --> CL
  API --> SM
```

How the pieces connect:

1. The browser loads the React app from Vercel.
2. The app calls `/api/...` on its own domain. Vercel rewrites those calls to the Render API (`client/vercel.json`). Because the browser only talks to one domain, the login cookie is first-party.
3. Vercel cannot carry WebSockets through a rewrite. So Socket.IO connects straight to Render (`VITE_SOCKET_URL`). The cookie is not used there. The app first asks `GET /api/auth/socket-token` for a token that lives 2 minutes, then sends it in the socket handshake.
4. The API reads and writes MongoDB Atlas. It uses Redis for the cache and for shared rate-limit counters. It uploads attachments to Cloudinary. It sends reminder and welcome emails over SMTP when SMTP is configured; otherwise it logs them.
5. node-cron runs inside the API process.

Locally there is no Vercel, Redis, Cloudinary or SMTP. The Vite dev server proxies `/api` and `/socket.io`, the cache and rate limits use memory, and mail is logged.

## Database design

```mermaid
erDiagram
  USER {
    ObjectId _id PK
    string name
    string email UK
    string passwordHash "bcrypt, never sent"
    string role "user or admin"
    number hue "avatar and cursor colour"
    date lastActiveAt
  }
  BOARD {
    ObjectId _id PK
    string name
    string key "2 to 5 letters"
    string color
    ObjectId owner FK
    string inviteCode UK
    number nextNumber "task counter"
  }
  BOARD_MEMBER {
    ObjectId user FK
    string role "owner, editor or viewer"
    date joinedAt
  }
  COLUMN {
    ObjectId _id PK
    string name
    string color
    boolean isDone
    number wipLimit "0 means no limit"
  }
  TASK {
    ObjectId _id PK
    ObjectId board FK
    ObjectId column "id of a COLUMN"
    number order "fractional position"
    number number "FEST-12"
    string title
    string description
    string priority
    date due
    date completedAt
    array labels
    array checklist
    array attachments "url, name, size, type"
    object reminders "dueSoonAt, overdueAt"
    ObjectId createdBy FK
  }
  COMMENT {
    ObjectId _id PK
    ObjectId task FK
    ObjectId board FK
    ObjectId author FK
    string body
  }
  NOTIFICATION {
    ObjectId _id PK
    ObjectId user FK
    string type "assigned, mentioned, due_soon, overdue"
    ObjectId task FK
    ObjectId board FK
    ObjectId actor FK
    boolean read
  }
  ACTIVITY {
    ObjectId _id PK
    ObjectId board FK
    ObjectId actor FK
    string verb
    object task "snapshot: id, title, number"
    object meta
  }

  USER ||--o{ BOARD : owns
  BOARD ||--|{ BOARD_MEMBER : "members (embedded)"
  USER ||--o{ BOARD_MEMBER : "is"
  BOARD ||--|{ COLUMN : "columns (embedded)"
  BOARD ||--o{ TASK : has
  COLUMN ||--o{ TASK : holds
  USER }o--o{ TASK : "assignees"
  USER ||--o{ TASK : "createdBy"
  TASK ||--o{ COMMENT : has
  USER ||--o{ COMMENT : writes
  USER ||--o{ NOTIFICATION : receives
  TASK ||--o{ NOTIFICATION : "is about"
  BOARD ||--o{ ACTIVITY : "feed of"
  USER ||--o{ ACTIVITY : performs
```

Design choices:

- **Embedded:** `members` (1 to 50) and `columns` (1 to 12) live inside the Board document. They are small and always read with the board.
- **Separate collections:** Task, Comment, Notification and Activity can grow without limit and are queried on their own, so each has its own indexes (for example Task `{board, column, order}` and a unique `{board, number}`).
- **Activity keeps a snapshot** of the task (id, title, number), so the feed still reads well after the task is deleted.
- **Fractional `order`:** a task's position in a column is a number. Moving a card writes one task only (see Part C in [docs/TEAM.md](docs/TEAM.md)).
- Mongoose validation rules are on every schema: required fields, lengths, enums, regex for colours, keys and invite codes, and limits on labels, checklist items and attachments.

## REST API

All paths start with `/api`. JSON in and out. Errors look like `{ "message": "...", "errors": { "field": "..." } }`. Full request and response shapes are in [docs/API_CONTRACT.md](docs/API_CONTRACT.md).

"Member" means any role on that board. A platform admin can call the read routes on any board, but every write returns 403.

| Method | Path | Who can call | Purpose |
|---|---|---|---|
| GET | `/health` | Anyone | Server status and cache backend |
| POST | `/auth/register` | Anyone (rate limited) | Create account, set session cookie |
| POST | `/auth/login` | Anyone (rate limited) | Log in, set session cookie |
| POST | `/auth/logout` | Anyone | Clear the cookie |
| GET | `/auth/me` | Logged in | Current user |
| GET | `/auth/socket-token` | Logged in | 2-minute token for the socket handshake |
| GET | `/boards` | Logged in | My boards with my role and task counts |
| POST | `/boards` | Logged in | Create a board. Creator is owner. Five default columns |
| POST | `/boards/join` | Logged in | Join with an invite code, as editor |
| GET | `/boards/:boardId` | Member, admin | One board and my role |
| PATCH | `/boards/:boardId` | Owner | Rename or recolour |
| DELETE | `/boards/:boardId` | Owner | Delete board, tasks, comments, activity, notifications, files |
| POST | `/boards/:boardId/invite/rotate` | Owner | New invite code |
| PATCH | `/boards/:boardId/members/:userId` | Owner | Set a member to editor or viewer |
| DELETE | `/boards/:boardId/members/:userId` | Owner removes anyone, a member removes self | Remove or leave. The owner cannot leave |
| POST | `/boards/:boardId/columns` | Editor, owner | Add a column |
| PATCH | `/boards/:boardId/columns/:columnId` | Editor, owner | Rename, recolour or set the work limit (`wipLimit`, 0 to 99, 0 means no limit) |
| DELETE | `/boards/:boardId/columns/:columnId` | Editor, owner | Delete an empty column (409 if it has tasks or is the last one) |
| GET | `/boards/:boardId/dashboard` | Member, admin | Board figures for the charts. Cached 60 s, `X-Cache` header |
| GET | `/boards/:boardId/activity` | Member, admin | Activity feed, newest first |
| GET | `/boards/:boardId/tasks` | Member, admin | List with `q`, `assignee`, `priority`, `label`, `column`, `due`, `page`, `limit` |
| POST | `/boards/:boardId/tasks` | Editor, owner | Create a task |
| GET | `/boards/:boardId/tasks/:taskId` | Member, admin | Task with comments and activity |
| PATCH | `/boards/:boardId/tasks/:taskId` | Editor, owner | Edit fields, assignees, checklist |
| POST | `/boards/:boardId/tasks/:taskId/move` | Editor, owner | Move to a column at an order value |
| DELETE | `/boards/:boardId/tasks/:taskId` | Editor, owner | Delete a task |
| POST | `/boards/:boardId/tasks/:taskId/comments` | Editor, owner | Add a comment. `@name` notifies |
| POST | `/boards/:boardId/tasks/:taskId/attachments` | Editor, owner (upload limited) | Upload one file to Cloudinary |
| DELETE | `/boards/:boardId/tasks/:taskId/attachments/:attachmentId` | Editor, owner | Remove a file |
| GET | `/me/tasks` | Logged in | My open tasks across boards |
| GET | `/notifications` | Logged in | My notifications and unread count |
| PATCH | `/notifications/:id/read` | Logged in (own only) | Mark one read |
| POST | `/notifications/read-all` | Logged in | Mark all read |
| GET | `/admin/stats` | Platform admin | Totals and sign-ups. Cached 60 s, `X-Cache` header |
| GET | `/admin/users` | Platform admin | Search users, with pages |
| PATCH | `/admin/users/:id/role` | Platform admin | Set role to user or admin (not your own) |
| GET | `/admin/boards` | Platform admin | All boards with member and task counts |

## Socket events

Socket.IO on the same server as the API. The client sends a socket token in `auth.token`. Each socket joins a private room `user:<id>`. A board room `board:<id>` can only be joined by a member (or an admin, who only watches).

| Event | Direction | Payload | Meaning |
|---|---|---|---|
| `board:join` | client to server | `boardId`, ack `{ ok, online }` | Join a board room. Leaves the previous one |
| `board:leave` | client to server | `boardId` | Leave a board room |
| `cursor` | client to server | `{ boardId, x, y }` (0 to 1) | My pointer on the board |
| `viewing` | client to server | `{ boardId, taskId or null }` | The task I have open |
| `typing` | client to server | `{ boardId, taskId }` | I am typing a comment on this task (sent at most once every 1.5 s) |
| `presence` | server to room | `{ online: [userId] }` | Who is on the board |
| `cursor` | server to others in room | `{ userId, name, hue, x, y }` | Someone else's pointer (volatile) |
| `cursor:leave` | server to room | `{ userId }` | Someone left or disconnected |
| `viewing` | server to others in room | `{ userId, name, hue, taskId }` | Someone opened or closed a task |
| `typing` | server to others in room | `{ userId, name, hue, taskId }` | Someone is typing a comment (volatile, never stored) |
| `task:created` `task:updated` `task:moved` | server to room | `{ task, actorId }` | A task changed |
| `task:deleted` | server to room | `{ taskId, actorId }` | A task was deleted |
| `comment:created` | server to room | `{ taskId, comment }` | New comment |
| `board:updated` | server to room | `{ board }` | Members, columns or settings changed |
| `activity` | server to room | `{ item }` | New activity item |
| `notification` | server to `user:<id>` | `{ notification }` | A new notification for one user |

## Advanced features

The brief asks for at least two. TaskFlow has twenty-one sections: the original eight, a ninth with five smaller board tools, seven added on 2 December 2026 (sections 10 to 16) and five more team features (sections 17 to 21). Each one is used by the app, not added for show. Longer answers for the viva are in `docs/viva/`.

### How a team uses TaskFlow

1. **Set up.** The owner makes a board, invites the team and turns on the share link. The mentor scans the QR code and watches the board without an account.
2. **Add work.** Anyone presses Ctrl+K and types a task, or says it out loud with the microphone button.
3. **Mark blockers.** A card that waits on another card gets "blocked by". Moving it early shows a warning.
4. **Let the board move itself.** Automation rules fire on moves and labels. A commit that names a card (for example `TF-12`) moves that card.
5. **Stand up every day.** The team opens live standup. One person presents, everyone sees the same screen, and the AI digest sums up the last day.
6. **Read the board.** The Flow tab shows where work is stuck. The Team tab shows who has too much.

### 1. Real-time multiplayer board

- **What:** Changes appear in every open browser without a refresh. You see other people's live cursors, who is online, and a "Kabir is viewing" tag on a card when someone has it open.
- **Why:** A shared board is only useful if it is shared right now. Two people should not move the same card without knowing.
- **How:** Socket.IO. After every write the controller calls `emitToBoard` (`server/src/sockets/index.js`). The client hook `useBoardSocket` (`client/src/hooks/useLiveSocket.js`) writes the event into the TanStack Query cache and flashes the card. Cursors are sent as 0 to 1 positions, at most every 40 ms, and relayed as `volatile` messages that are never stored. Presence comes from the sockets in the room. Notifications go to the private `user:<id>` room.
- **Demo:** Open two windows, Aarav in one and Kabir in a private window. Move the mouse in Kabir's window: Aarav sees a cursor labelled Kabir. Create or drag a card in one window: it moves in the other. Open a card in one window: the other shows "is viewing" on it.

### 2. Quick add with natural language (Ctrl+K)

- **What:** Press Ctrl+K (Cmd+K on Mac) on a board and type one line, for example `Fix login redirect @kabir fri !high #backend`. It becomes a task with assignee Kabir, due Friday, priority High and label backend. The recognised words are coloured as you type.
- **Why:** Creating a task should take five seconds, not a form with six fields.
- **How:** `client/src/lib/quickParse.js` is a pure function that scans the text. A word is only a token when it starts a word. It understands `@person`, `#label`, `!` (high), `!!` or `!urgent`, `!low`, `!med`, and dates: today, tomorrow, a weekday name, `next week`, `in 3 days`, `25/12`. It returns the clean title and the position of each token. `QuickAdd.jsx` draws the colours and then sends a normal `POST /tasks`, which the server validates again. Shift+Enter creates the task and keeps the box open.
- **Demo:** Press Ctrl+K and type the example above. Show the chips under the input, then press Enter.

### 3. Redis cache with a visible HIT or MISS

- **What:** The board dashboard and the admin stats are cached for 60 seconds. The response carries an `X-Cache: HIT` or `MISS` header. The Dashboard and Admin pages show a "Cache HIT" chip with the backend (`redis` or `memory`) and running hit and miss counts.
- **Why:** The dashboard runs several aggregations over all tasks of a board. Many people open it often, and the answer rarely changes.
- **How:** `server/src/services/cache.js` has `cache.wrap(key, ttl, loader)`. It uses Redis when `REDIS_URL` is set and an in-memory map otherwise. Every task, column, member or board write calls `invalidateBoard`, which deletes the `board:<id>:` and `admin:` keys. If Redis is down the loader runs instead, so the page still works.
- **Demo:** Open the Dashboard tab: chip says MISS. Press Reload: HIT. Move a card in the other window, press Reload: MISS again, because the write cleared the cache. On the live site the chip should say `redis`.

### 4. Rate limiting (HTTP 429)

- **What:** More than 5 failed logins or sign-ups in 15 minutes from one IP get HTTP 429 and the message "Too many login attempts. Try again in 15 minutes." Uploads are limited to 10 per 10 minutes per user. The whole API is limited to 300 requests per minute per IP.
- **Why:** Stops password guessing and stops one client from flooding the server.
- **How:** `express-rate-limit` in `server/src/middleware/rateLimiters.js`. Successful logins are not counted. With Redis configured the counters live in Redis (`rate-limit-redis`), so the limit holds across several server instances.
- **Demo:** On the login page enter a wrong password six times. The sixth try shows the 429 message. Do this last in the demo: it also blocks correct logins from your IP for up to 15 minutes. The test `tests/rateLimit.test.js` checks the status sequence 401, 401, 401, 401, 401, 429.

### 5. Cloudinary file attachments

- **What:** Editors attach JPG, PNG, WEBP or PDF files (up to 5 MB, 10 per task) to a task. Files are stored in Cloudinary, not on the server disk.
- **Why:** The API host has no permanent disk, and users upload files they do not control.
- **How:** Three checks run before anything is stored. (1) `multer` allows only four MIME types and 5 MB. (2) `sniffMatches` reads the first bytes of the file, so a `.exe` renamed to `.png` is refused with 415. (3) The upload limiter. The file is kept in memory and streamed to Cloudinary under `taskflow/<boardId>`. Only the URL, name, size and type are sent to the browser. Files are deleted from Cloudinary when the task, attachment or board is deleted.
- **Demo:** Open a card, press Attach, pick a PDF: it appears in the Files list. Then try a text file renamed to `fake.png`: the server answers "That file is not really a JPG, PNG, WEBP or PDF". Uploads need the three `CLOUDINARY_*` variables on the server; without them the API answers 503 "File storage is not configured on this server".

### 6. Scheduled reminders (node-cron) with email

- **What:** Two scheduled jobs. Every 15 minutes: open tasks due within 24 hours get a "due soon" notification and email for each assignee. Every day at 09:00 India time: open tasks past their due date get an "overdue" notification and email.
- **Why:** People forget deadlines. The app should remind them without anyone asking.
- **How:** `server/src/jobs/cron.js`. Each task is claimed with an atomic update (`reminders.dueSoonAt` set only if it is still null), so a reminder is sent once, even if two servers run the job. Changing the due date resets the flags. Notifications go out live over the socket. Email uses Nodemailer. If SMTP is not configured, the message is written to the log instead. `ENABLE_CRON=false` turns the jobs off, and they never start under test.
- **Demo:** Waiting 15 minutes is too long for a demo, so set a task due in a few hours, restart the server and show the due-soon notification in the assignee's bell, show `tests/cron.test.js` (sends once, not twice, and again after a new due date), and show the log line `[cron] TaskFlow reminders: ...` in the Render logs. Tasks that are due within 24 hours and have not been reminded get their reminder at the first tick after the server starts.

### 7. Dashboard with MongoDB aggregation and charts

- **What:** The Dashboard tab shows open, shipped this week, overdue and due in 48 hours, plus a 14-day burndown line, workload per person, tasks by column and tasks by priority. The Admin page shows totals and a 30-day sign-up chart.
- **Why:** A team lead wants to know whether the work is on track without counting cards.
- **How:** `server/src/controllers/dashboardController.js` runs one aggregation with `$facet`: totals, by column, by priority, workload (`$unwind` on assignees then `$group`) and a projection of created and completed dates. The burndown day-by-day counts are then computed in Node from that projection, in India time. The board list uses `$group` for task counts. Admin sign-ups use `$group` with `$dateToString`. The charts are drawn with Recharts.
- **Demo:** Open the Dashboard tab. Point out the burndown slope and the workload bars. Open the Admin page as admin@taskflow.app for the sign-up chart.

### 8. Automated tests (Jest and Supertest)

- **What:** API tests that run the real Express app against an in-memory MongoDB.
- **Why:** Roles and ownership rules are easy to break and hard to check by hand.
- **How:** `server/tests/*.test.js`: auth, boards and roles, IDOR checks, tasks and ordering, notifications, dashboard and cache, attachments, admin, cron jobs and rate limiting.
- **Result (run on 2 December 2026):** 6 suites, **48 tests, all passing**. Coverage: statements 78.68%, branches 60.74%, functions 77.51%, lines 82.2% (the brief asks for 60% or more).
- **Demo:** `cd server && npm test`.

### 9. Five more things big tools do

Board tools that most of the big trackers have. They were added after the first eight. All of them are in the client except the work limit field and the typing relay, which are small server changes.

- **Board replay.**
  - **What:** The Replay button on the board tab plays the board's history in 12 seconds. Cards appear when they were created and glide into Done when they were shipped. The percent in the progress strip climbs. A bar at the bottom has play and pause, a slider to scrub, the day, and "Back to live". Esc also leaves replay. The board is read-only while it plays.
  - **How:** `client/src/lib/replay.js` now replays from the flow ledger (section 10), so every column stop is exact. Tasks created before the ledger existed fall back to an estimate from `createdAt` and `completedAt`, and the bar says so for those only. Only created and shipped times are stored, so a card that is not yet shipped is put in a column by how far through its life it was. The bar says so ("stages before Done are estimated"). Work limits are not judged during replay for the same reason. `BoardLayout.jsx` runs the clock, `ReplayBar.jsx` is the control.
  - **Demo:** Open Campus Fest App, press Replay, watch the cards fill the board and the strip climb.
- **Undo.**
  - **What:** Every card move shows a toast with Undo. Ctrl+Z (Cmd+Z on Mac) undoes the last move. Deleting a task hides it at once. It is only deleted on the server after 5 seconds, unless Undo is pressed.
  - **How:** `BoardView.jsx` keeps the previous column and order of the last move and sends it back as a normal move. `removeWithUndo` in `client/src/hooks/useBoards.js` hides the task in the cache and starts a 5 second timer before it calls the delete route. Only the last move can be undone.
  - **Limit:** The delayed delete lives in the browser. If the tab is closed in those 5 seconds, the task is not deleted. Other people see the task disappear only when the server deletes it.
  - **Demo:** Drag a card, press Undo in the toast. Drag another, press Ctrl+Z. Delete a task from its drawer and press Undo in the toast.
- **Column work limits (Kanban WIP limits).**
  - **What:** An owner or editor sets a limit per column in Members & settings (the Limit menu on each column row, None or 1 to 10; the Done column has none). The column header shows `5/4 over` in red when the column is over its limit and `3/3 full` when it is at the limit. An over-limit column gets a red tint. Moving a card over the limit still works, but the toast warns: "In progress is over its limit: 5 of 4". Viewers see the number but cannot change it.
  - **How:** `wipLimit` on each embedded column, validated by `columnUpdateSchema` (integer, 0 to 99) and saved with `PATCH .../columns/:columnId`. The check is in `BoardView.jsx`. The test is in `server/tests/boards.test.js`.
  - **Demo:** Open the board as Aarav: In progress shows `5/4 over`, Review shows `3/3 full`.
- **Focus filter.**
  - **What:** A search box above the columns. Press `/` to jump to it. It matches the title, the key (like `FEST-12`) and the label (type `#backend`). The member avatars next to it focus one person's work: click an avatar, and click more to add people. Cards that do not match fade back instead of disappearing, so the board keeps its shape. A line shows "9 of 28 match" with a Clear button. Esc clears the filter.
  - **How:** Done in the browser in `BoardView.jsx`. Nothing is sent to the server.
  - **Demo:** Press `/`, type `#ops`. Then clear it and click Kabir's avatar.
- **Live typing.**
  - **What:** When someone types a comment, other people on the board see "Kabir is typing…" under the comments in the open task drawer. If that person is also the one shown on the card's "is viewing" tag, the tag changes to "is typing…". It fades 3.5 seconds after the last key.
  - **How:** The client emits `typing` at most once every 1.5 s (`sendTyping` in `useLiveSocket.js`). The server checks that the socket is in the board room and relays it as a volatile message, like cursors (`server/src/sockets/index.js`). Nothing is stored.
  - **Demo:** Two windows, same task open. Type in a comment box in one window: the other shows "is typing…".
- **Keyboard shortcut sheet.** Press `?` (or click the keyboard icon in the board header) to see the list: Ctrl+K quick add, `/` search, Ctrl+Z undo, Space and arrows to move a card, Enter to open it, Esc to close or clear, `?` for the sheet.

### 10. Flow ledger, cumulative flow diagram and aging work

- **What:** Every move of a card is recorded. The Flow tab shows a cumulative flow diagram (one band per column, day by day) and a cycle-time scatter with the 85th percentile line. Cards in progress get a small age dot that turns amber and then red once they are older than 85% of finished tasks.
- **Why:** Counts say how much work there is. Flow says where it is stuck. A wide In progress band or a red dot shows a bottleneck before a deadline is missed.
- **How:** An append-only `Transition` collection (task, from column, to column, time, who), indexed on `{board, at}`. It is written by the task services through one event bus (`server/src/services/events.js`). `server/src/services/flow.js` aggregates it per day and column; percentiles are computed in Node and cached with the board cache. Little's Law links the band width (work in progress) to cycle time.
- **Demo:** Flow tab. Point at the In progress band and one red age dot on the board.

### 11. Monte Carlo forecast: "When will it be done?"

- **What:** Pick the remaining tasks and the app answers with odds, for example "85% sure by 14 Dec, 95% by 18 Dec". A second mode answers "how many by Friday".
- **Why:** Every lead asks this. Story points guess; this uses the team's real finishing rate and says how sure it is.
- **How:** `server/src/services/forecast.js` replays 10,000 futures by drawing random past days of throughput from the last 30 days. A seeded generator (mulberry32) keeps one board's answer stable and the tests exact. With fewer than 10 finished tasks across 5 days the API answers 422 and the page shows an honest progress meter instead of a fake chart.
- **Demo:** Flow tab → Forecast. If the board is young, show the meter: that is the honest answer.

### 12. Command palette (Ctrl+K) with ranked search and actions

- **What:** Ctrl+K searches every task on your boards, typos included, and offers actions on the chosen task: assign me, move, set priority, copy link. Quick add stays as the create mode.
- **Why:** Keyboard-first speed, the way Linear and Raycast work.
- **How:** A weighted MongoDB text index (title 10, labels 5, description 1) with a prefix fallback for half-typed words. Board membership is part of the query itself, so a task from someone else's board can never be returned (IDOR test in `server/tests`).
- **Demo:** Ctrl+K, type a misspelt task title, Tab to the actions.

### 13. Dependencies and critical path

- **What:** A card can be "blocked by" other cards on the board. Moving a blocked card warns. Finishing a blocker tells people the next card is free. A graph shows the chain and highlights the longest one.
- **Why:** In team projects the order of work is the real coordination problem.
- **How:** `blockedBy` on each task. Saving runs a depth-first cycle check and answers 409 with the loop path. `server/src/services/graph.js` sorts the tasks and finds the longest path, weighted by median cycle time.
- **Demo:** Open a card → Dependencies → add a blocker. Try to make a loop: the 409 shows the path.

### 14. Automation rules

- **What:** "When a card moves to Review, assign a reviewer and add #qa." Rules are made in the Automations tab and fire live for everyone on the board.
- **Why:** Removes the repetitive admin that Trello's Butler handles.
- **How:** A `Rule` model (trigger and actions). `server/src/services/rules.js` listens on the event bus and runs actions through the same services as the API. A depth guard stops rule A and rule B from triggering each other forever.
- **Demo:** Make the rule above, drag a card to Review in one window, watch it change in the other.

### 15. Job queue, AI breakdown and standup, email 2FA and password reset

- **What:** Slow or fragile work (email, digests, AI, exports) runs in a background queue. Admins see it on the Jobs page, with attempts and a Retry button. "Break down" on a card suggests checklist steps you accept one by one. "Standup" summarises the last day as done, doing and blocked. Accounts can turn on a 6-digit email code at sign-in, and can reset a forgotten password.
- **Why:** A request should not wait on an email provider. The AI does real chores and writes nothing until you accept it. A second factor and a reset flow are basic account safety.
- **How:** BullMQ with 3 attempts and exponential backoff when `REDIS_URL` is set, and an in-memory runner with the same interface otherwise (the Jobs page says which). Cron now queues mail instead of sending it. AI uses Gemini (`GEMINI_API_KEY`) with a JSON schema and zod validation, and task text is passed as data. Without a key the button says "AI not configured" and the standup falls back to a summary built from the ledger. Sign-in codes are bcrypt-hashed, expire in 10 minutes and lock after 5 tries; no session cookie is set until the code is right. Reset tokens are stored hashed and work once. Mail goes through an HTTP email API (`EMAIL_PROVIDER`, `EMAIL_API_KEY`) because Render's free tier blocks SMTP ports.
- **Demo:** Account → Security → turn on 2FA, log out and back in. As admin, open Jobs.

### 16. Installable app, Docker, CI and API docs

- **What:** TaskFlow installs as an app and still opens boards offline (read-only, with a banner). `docker compose up --build` runs the whole stack. Every push runs tests and builds on GitHub Actions. `/api/docs` is interactive API documentation.
- **Why:** Campus Wi-Fi drops. Anyone can run the project with one command. Docs that come from the validators cannot drift from the code.
- **How:** `vite-plugin-pwa` with network-first caching of board reads only; sign-in routes are never cached and logout clears the cache. OpenAPI is generated from the existing zod schemas and served with swagger-ui. `.github/workflows/ci.yml`, `docker-compose.yml` (mongo, redis, api, web).
- **Demo:** Chrome → Install TaskFlow. DevTools → Offline → the board still opens.

### 17. Live share by QR code

- **What:** The owner turns on a share link and gets a QR code. Anyone who scans it sees the board, read-only, and it updates live. No account needed.
- **Why:** A mentor or an examiner can watch the team work without sign-up. Switching it off kills the link at once.
- **How:** `POST /api/share/:boardId` stores a random 192-bit token on the board. `GET /api/share/public/:token` returns the board, the tasks and initials only for assignees, never emails or names. It is rate limited (429). Turning sharing off deletes the token.
- **Demo:** Board header → Share → show the QR. The audience scans it and sees the board. Move a card and they see it move.

### 18. GitHub commits move cards

- **What:** A commit message that names a card, such as `fix login TF-12`, moves that card to the done column. The board owner pastes the webhook URL and secret into the GitHub repository settings.
- **Why:** The board stays true without anyone dragging cards after a push.
- **How:** `POST /api/github/:boardId/webhook` checks the `X-Hub-Signature-256` HMAC over the raw request body with `crypto.timingSafeEqual`, and answers 401 if it does not match. The secret is made by `POST /api/github/:boardId/secret` and shown once. Moves go through the same task service as the API, so rules, live updates and the flow ledger all fire.
- **Demo:** Push a commit with `TF-12` in the message. The card moves in the open browser.

### 19. Voice quick add

- **What:** A microphone button in the quick add box. Say "Fix login redirect for Kabir Friday high priority" and the same chips appear as when typing.
- **Why:** Faster on a phone, and handy when hands are busy.
- **How:** The browser's Web Speech API turns speech into text in the browser. The text then goes through the existing quick add parser, so no audio is sent to our server. It works in Chrome and Edge only. In other browsers the button is hidden and typing still works.
- **Demo:** Ctrl+K, click the microphone, say a task. In a second browser, an automation rule fires on the new card.

### 20. Team workload tab

- **What:** The Team tab shows open tasks per person, and flags anyone who carries much more than the others. A button suggests moving cards to people with less work.
- **Why:** Overload is invisible in a column view. It shows up as late tasks one week later.
- **How:** Open tasks per member are counted in one aggregation. A person is flagged when they hold at least 3 open tasks and more than 1.5 times the fair share (open tasks divided by members). The rebalance only suggests; a person confirms each move. Moving a blocked card still shows the dependency warning.
- **Demo:** Team tab, point at the flagged person, accept one suggestion, then move a blocked card to show the warning.

### 21. Live standup mode

- **What:** A shared standup screen. One person presents and steps through the team. Everyone on the board sees the same card and speaker. The AI digest of the last 24 hours is shown at the end.
- **Why:** A remote standup needs one shared view, not five people sharing screens.
- **How:** Socket.IO events in a board room. The standup state (who presents, which step) is kept in server memory, not the database. If the server restarts, the standup ends and the next person starts a new one. If the presenter disconnects, the state is cleared and others see "standup ended". The digest uses section 15.
- **Demo:** Start standup on two browsers, step through, then show the digest.

## Roles and permissions (RBAC)

There are two levels.

**Platform role** (`User.role`): `user` or `admin`. Checked by `requireRole('admin')` on every `/api/admin` route. The Admin page is only a convenience in the UI; the server decides.

**Board role** (`Board.members[].role`): `owner`, `editor` or `viewer`. Checked by `requireBoardMember` and `requireBoardRole(min)`, where viewer < editor < owner.

| Action | Viewer | Editor | Owner | Platform admin (not a member) |
|---|---|---|---|---|
| Read board, tasks, dashboard, activity | Yes | Yes | Yes | Yes |
| See the invite code | No | Yes | Yes | No |
| Create, edit, move, delete tasks | No | Yes | Yes | No |
| Comment, attach files | No | Yes | Yes | No |
| Add, rename, delete columns | No | Yes | Yes | No |
| Rename or recolour board | No | No | Yes | No |
| Change member roles, remove members | No | No | Yes | No |
| Rotate invite code, delete board | No | No | Yes | No |
| Leave the board | Yes | Yes | No | No |
| Use `/api/admin/*` | No | No | No | Yes |

A platform admin who is not on a board is treated as `admin-readonly`: every write returns 403 "Admins have read-only access to boards". The UI shows such a person as a viewer.

## Security

| Area | What is done | Where |
|---|---|---|
| Passwords | bcrypt with cost 12. The hash is `select: false`, so it is never loaded by accident | `models/User.js` |
| Sessions | JWT in an httpOnly cookie `tf_token`, 7 days. In production the cookie is `Secure` and `SameSite=None`. In development it is `SameSite=Lax` | `middleware/auth.js` |
| Token types | The JWT carries `typ: session` or `typ: socket`, so one cannot be used as the other. Socket tokens last 2 minutes | `authController.js`, `sockets/index.js` |
| Login errors | Unknown email and wrong password give the same message | `authController.js` |
| Headers | `helmet()` with its defaults. `x-powered-by` is off | `app.js` |
| CORS | An allowlist from `CLIENT_ORIGIN` with credentials. The same list is used for Socket.IO | `app.js`, `sockets/index.js` |
| CSRF | Every non-GET request under `/api` passes an Origin check. A request whose `Origin` is not in `CLIENT_ORIGIN` gets 403 "Request blocked: unknown origin". This covers the multipart upload too. Requests with no `Origin` header (curl, tests) pass | `app.js`, test in `tests/boards.test.js` |
| Validation | zod schemas for params, query and body on every route. Ids must be valid ObjectIds. Unknown body fields are dropped | `validators/schemas.js`, `middleware/validate.js` |
| IDOR | A task is always loaded with the board in the URL. Columns and assignees must belong to that board. Notifications are loaded with the user id, so someone else's id behaves like a missing one | `taskController.js`, `meController.js` |
| Data exposure | The invite code is hidden from viewers. Cloudinary ids, reminder flags and the internal task counter are never sent | `models/Board.js`, `models/Task.js` |
| Search | User text is regex-escaped before it goes to MongoDB | `taskController.js`, `adminController.js` |
| Uploads | Type allowlist, 5 MB limit, magic-byte check, file name cleaned, memory storage | `middleware/upload.js`, `taskController.js` |
| Errors | One error handler. In production a 500 never leaks its message | `middleware/errorHandler.js` |
| Secrets | All in environment variables. `.env` is in `.gitignore`. In production the server refuses to start without `MONGO_URI`, `JWT_SECRET` and `CLIENT_ORIGIN` | `config/env.js`, `.gitignore` |
| Body size | JSON bodies are limited to 100 kb | `app.js` |

Known limits, so nobody is surprised:

- There is no CSRF token. Protection is the Origin check on every non-GET request, plus CORS. A client that sends no `Origin` header is not blocked, which is fine for scripts but means the check only protects browsers.
- Behind the Vercel rewrite, the IP the rate limiter sees depends on `TRUST_PROXY` (2 in production by default: Vercel, then Render). This was not checked on the live deployment.
- The cache hit and miss counters are per server process.
- Quick add reads any word that starts with a weekday prefix as a date. For example "Monitor logs" becomes "logs" due on Monday.
- Task order uses midpoints and has no rebalancing step.
- The 5 second delayed delete behind Undo runs in the browser. If the tab is closed in that time, the task stays.

## Local setup

You need Node.js 20 or newer. You do **not** need to install MongoDB. When `MONGO_URI` is empty, the server starts an in-memory MongoDB and loads the demo data. Data resets every time the server restarts. The first `npm install` in `/server` downloads a MongoDB binary, so it needs internet.

```bash
git clone https://github.com/WynautBhav/taskflow.git
cd taskflow

# Terminal 1: API on http://localhost:5050
cd server
cp .env.example .env
npm install
npm run dev

# Terminal 2: client on http://localhost:5180
cd client
npm install
npm run dev
```

Open http://localhost:5180 and log in with a demo account below. The Vite dev server proxies `/api` and `/socket.io` to port 5050, so you do not need to set any client variables.

Without Redis, Cloudinary and SMTP: the cache and rate limits use memory, emails are logged to the console, and file upload answers 503.

Useful commands:

| Where | Command | What it does |
|---|---|---|
| `server` | `npm test` | Run all API tests |
| `server` | `npm run test:coverage` | Tests with a coverage summary |
| `server` | `npm run lint` | ESLint |
| `server` | `npm run seed` | Reset the database in `MONGO_URI` to the demo data (refuses to run without `MONGO_URI`) |
| `client` | `npm run build` | Production build into `dist` |
| `client` | `npm run lint` | oxlint |

### Environment variables

Copy the `.env.example` files. Real values are never committed.

**server/.env**

| Name | Required | Purpose |
|---|---|---|
| `NODE_ENV` | Yes in production | `production` turns on secure cookies, hides 500 messages, disables the auto seed |
| `PORT` | No | Port (default 5050) |
| `MONGO_URI` | Yes in production | MongoDB connection string. Empty means in-memory MongoDB |
| `JWT_SECRET` | Yes in production | Secret for signing tokens |
| `JWT_EXPIRES_IN` | No | Session length (default 7d) |
| `CLIENT_ORIGIN` | Yes in production | Comma-separated allowed frontend origins (CORS, Socket.IO and the Origin check on writes) |
| `TRUST_PROXY` | No | How many proxies sit in front of the API, so rate limits see the real client IP. Default 2 in production (Vercel rewrite, then Render) and 0 otherwise. Leave unset locally |
| `REDIS_URL` | No | Redis for cache and rate limits. Empty means memory |
| `CLOUDINARY_CLOUD_NAME` | For uploads | Cloudinary account |
| `CLOUDINARY_API_KEY` | For uploads | Cloudinary key |
| `CLOUDINARY_API_SECRET` | For uploads | Cloudinary secret |
| `SMTP_HOST` | No | Mail server. Empty means emails are logged |
| `SMTP_PORT` | No | Mail port (default 587) |
| `SMTP_USER` | No | Mail user |
| `SMTP_PASS` | No | Mail password |
| `MAIL_FROM` | No | From address |
| `ENABLE_CRON` | No | `false` turns the reminder jobs off |
| `MONGOMS_DISABLE_POSTINSTALL` | Render only | Set to `1` in `render.yaml` to skip the local MongoDB download |

**client/.env** (both can stay empty locally)

| Name | Purpose |
|---|---|
| `VITE_API_URL` | Leave empty. The app calls `/api` on its own domain |
| `VITE_SOCKET_URL` | Empty locally. In production set it to the Render URL, because the socket cannot go through the Vercel rewrite |

## Logins

The app ships with **no demo data**. Every board, task and user is created by hand.

| Account | How it exists | Email | Password |
|---|---|---|---|
| Admin | Created on start from `ADMIN_EMAIL` and `ADMIN_PASSWORD` (only if missing; the password is never overwritten) | TODO(team) | TODO(team) |
| User | Registered through the normal sign-up page on the live site | TODO(team) | TODO(team) |

## Deployment

Order: database first, then the API, then the client, then fix the URLs.

1. **MongoDB Atlas.** Create a free cluster and a database user. Allow network access from anywhere (Render's addresses change on the free plan). Copy the connection string. That is `MONGO_URI`.
2. **Upstash Redis.** Create a database. Copy the `rediss://` URL. That is `REDIS_URL`.
3. **Cloudinary.** Create a free account. Copy the cloud name, API key and API secret.
4. **Render (API).** New, Blueprint, pick this repo. `render.yaml` creates the web service `taskflow-api` (root `server`, `npm ci`, `npm start`, health check `/api/health`). It generates `JWT_SECRET` itself. In the dashboard fill in `MONGO_URI`, `REDIS_URL`, the three `CLOUDINARY_*` values, and `CLIENT_ORIGIN` (the Vercel URL, with no trailing slash). To send real email, also add the `SMTP_*` values and `MAIL_FROM` by hand; they are not in the blueprint.
5. **Vercel (client).** Import the repo, set the root directory to `client`. Framework preset: Vite. Add the environment variable `VITE_SOCKET_URL` with the Render URL. `client/vercel.json` rewrites `/api/*` to `https://taskflow-api.onrender.com` and sends every other path to `index.html`. If your Render service got a different URL, change the `destination` in `vercel.json` and push.
6. **Back to Render.** Set `CLIENT_ORIGIN` to the final Vercel URL and redeploy.
7. **Demo data.** The server never seeds in production. Load it once from your own computer:

   ```bash
   cd server
   MONGO_URI="<your Atlas string>" npm run seed
   ```

   This **deletes** all users, boards, tasks, comments, notifications and activity in that database, then loads the demo set. Never run it against a database with real data. The seed dates are relative to the day you run it, so run it the day before the demo.
8. **Check.** Open `<render url>/api/health`: you should see `"cache":"redis"`. Then log in on the Vercel URL.

Render's free plan puts the service to sleep when idle. Open `/api/health` a few minutes before the demo so the first request is not slow.

## Demo script (about 10 minutes)

It follows the brief's Part D order. The slides are in `docs/slides.pdf`. The demo must run on the deployed site, not on localhost, because the audience scans a QR code with their phones and the GitHub webhook needs a public URL. The forecast needs 10 finished tasks across 5 days, so use the seeded board or finish tasks beforehand.

**Before you start**

- Wake the API: open `<render url>/api/health`.
- Window 1: normal browser window, logged in as Aarav, on the Campus Fest App board.
- Window 2: a private window (a normal window would share Aarav's cookie), logged in as Kabir, same board. Put the two windows side by side.
- Do not do the rate-limit test until the very end.
- Turn on sharing and the GitHub webhook on the board before you start, and have a phone ready to scan.

| Time | Moment | What to say and do |
|---|---|---|
| 0:00 | 1. Live teamwork and QR scan | Window 1 as Aarav, window 2 (private) as Kabir, side by side. Drag a card in one, show it move in the other, show the cursors. Open Share, show the QR, and ask the audience to scan it. They see the board live. |
| 2:00 | 2. Voice add and a rule firing | Ctrl+K, click the microphone, say a task (Chrome or Edge). The chips appear. A rule "moved to Review assigns Kabir" fires in the second browser. Mention that speech runs in the browser. |
| 4:00 | 3. GitHub commit moves a card | Push a commit with `TF-12` in the message. The card moves on both screens. Say that the webhook checks an HMAC signature. |
| 5:30 | 4. Team tab and dependency warning | Team tab: one person is flagged as overloaded. Accept a rebalance suggestion. Then move a blocked card and show the dependency warning. Show the Flow tab forecast if there are 10 finished tasks across 5 days. |
| 7:30 | 5. Live standup with AI digest | Start live standup in both windows. Step through the team, then show the AI digest. |
| 9:00 | 6. Rate limit and tests | Run `npm test` in `server`. Last of all, enter a wrong password six times on the login page for the 429 message. Then questions; see [docs/TEAM.md](docs/TEAM.md) and `docs/viva/showcase.md`. |

## Repository layout

```
client/                 React app (Vite)
  src/App.jsx           routes and guards
  src/components/       board, layout, ui
  src/pages/            landing, auth, app pages
  src/hooks/            data hooks and socket hooks
  src/stores/           Zustand stores (auth, live)
  src/lib/              api client, socket, quickParse, formatting
  vercel.json           /api rewrite and SPA fallback
server/                 Express API
  src/routes/           URL to controller mapping
  src/controllers/      request handling
  src/models/           Mongoose schemas
  src/middleware/       auth, board roles, validation, rate limits, upload, errors
  src/validators/       zod schemas
  src/services/         cache, mailer, notify, activity, files
  src/sockets/          Socket.IO server
  src/jobs/             node-cron reminders
  src/utils/seed.js     demo data
  tests/                Jest and Supertest
docs/                   API contract, team notes, slides
render.yaml             Render blueprint
```
