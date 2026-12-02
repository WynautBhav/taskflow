# TaskFlow: project brief for the viva

Everything TaskFlow uses, what it does and why we chose it, split into **frontend**, **backend** and **database**. Every member should be able to answer from any section; the guide says the viva can ask anyone about any part of the code.

Team: Vaibhav Sharma (2024BTech125), Adhya Mittal (2024BTech015), Vaibhav Sharma (2024BTech084).

Deeper answers per feature are in the other files in this folder: `flow.md`, `workflow.md`, `jobs-ai-auth.md`, `ops.md`, `ui-redesign.md`, `showcase.md`.

---

## 0. The 30-second answer

**What it is:** a live task board for student teams. Boards have columns and tasks; everyone on the board sees changes the moment they happen.

**The problem:** team project work lives in chats and sheets. Nobody sees the same picture, one person carries the load, blocked work goes unnoticed, and "when will it be done?" gets a guess.

**Users and roles:** per board, an **owner**, **editors** and **viewers**; across the platform, an **admin**. Roles are checked on the server for every request.

**Stack:** MERN. React (Vite) on Vercel, Node + Express on Render, MongoDB Atlas. Extras: Socket.IO, Redis, BullMQ, Cloudinary, Gemini, an email API, GitHub webhooks.

### How one request travels (learn this by heart)

1. The user drags a card. React updates the screen at once (optimistic update) and sends `POST /api/boards/:boardId/tasks/:taskId/move` with the session cookie.
2. Express runs: Helmet headers → CORS and origin check → JSON parser → request log → rate limiter → `requireAuth` (verifies the JWT in the cookie) → `requireBoardMember` and `requireBoardRole('editor')` → zod validation → controller.
3. The controller updates the task in MongoDB, writes a **Transition** row (the move history) and an **Activity** row, and clears the board's cache.
4. It emits a `task:moved` event on the **event bus**; automation rules and flow charts react to it.
5. Socket.IO sends `task:moved` to everyone in the `board:<id>` room, so other browsers move the card without a refresh.
6. If anything fails, the error goes to the **central error handler**, which sends one consistent JSON shape with the right status code, and the client rolls the card back.

---

## 1. Frontend (`/client`)

### What we use and why

| Tech | What it does here | Why we chose it |
|---|---|---|
| **React 19** | All screens are components | Required by the course; component reuse |
| **Vite** | Dev server and production build | Fast reloads; simple config; PWA plugin |
| **React Router 7** | Pages, nested board tabs, protected routes | SPA navigation without page reloads |
| **Zustand** | Global state: the signed-in user (`authStore`), live presence (`liveStore`) | Tiny, no boilerplate, works outside components (sockets) |
| **TanStack Query** | Server data: fetch, cache, refetch, optimistic updates | Loading/error states for free; socket events write straight into its cache |
| **axios** | HTTP client with `withCredentials: true` | Sends the httpOnly cookie automatically; one place for error messages |
| **react-hook-form + zod** | Forms and client-side validation | Clear field errors before any request; the same rules as the server |
| **Tailwind CSS v4** | Styling with design tokens in `index.css` | One set of colours, spacing and type for light and dark mode |
| **Radix UI** | Accessible dialogs, menus, tabs, selects, tooltips | Keyboard and screen-reader support built in |
| **@dnd-kit** | Drag and drop of cards | Accessible drag with keyboard support, unlike HTML5 drag |
| **cmdk** | Ctrl+K command palette | Fast filtered lists with keyboard navigation |
| **Recharts** | Dashboard, flow diagram, cycle-time scatter, forecast | Declarative React charts |
| **socket.io-client** | Live board updates, cursors, typing, standup | Matches the server; reconnects on its own |
| **vite-plugin-pwa (Workbox)** | Installable app, offline read of boards | Campus Wi-Fi drops |
| **qrcode** | QR code for the live share link | Audience can open the board on a phone |
| **Web Speech API** (browser built-in) | Voice quick add | No server or key needed; Chrome and Edge only |
| **sonner** | Toasts (Undo, errors) | Small and accessible |
| **lucide-react** | Icons | Consistent line icons |
| **motion, gsap** | Small UI animations | Smooth transitions. They respect "reduce motion". These do **not** count as advanced features (the guide says so) |
| **oxlint** | Lint | Fast checks in CI |

### Pages and where things live

- `src/App.jsx`: all routes. `ProtectedRoute` sends signed-out users to login; `AdminRoute` admits admins only; `GuestRoute` keeps signed-in users away from login.
- `src/pages/app/`: Home (boards), My tasks, Security (2FA), Admin, Jobs, and the board tabs: Board, Flow, Calendar, Dashboard, Automations, Team, Standup, Members & settings.
- `src/pages/PublicBoard.jsx`: the read-only board opened from the QR link (no login).
- `src/components/ui/`: reusable primitives (Button, Input, Dialog, Avatar, States).
- `src/hooks/`: data hooks (`useBoards`, `useFlow`) and the socket hook (`useLiveSocket`).
- `src/lib/`: pure logic: `quickParse` (one-line task parser), `voiceToQuick`, `replay`, `api`.

### Guide requirements, and where we meet them

| Requirement | Where |
|---|---|
| SPA with protected routes | `App.jsx`, `components/layout/Guards.jsx` |
| Reusable components, proper state | `components/ui/*`; Zustand + TanStack Query |
| Forms with validation and messages | Login, Register, Reset (react-hook-form + zod) |
| Loading, empty and error states | `components/ui/States.jsx`; every list and tab |
| Responsive | Tested at 390, 768 and 1440 px; bottom tab bar on phones |

### Likely questions

- **Why Zustand and TanStack Query, not Redux?** Two kinds of state. Server data (boards, tasks) belongs in a cache that knows about loading, refetching and staleness: TanStack Query. The little that is truly global and client-only (who is signed in, who is online) fits a tiny store: Zustand. Redux would mean more boilerplate for the same result.
- **Where is the JWT kept on the client?** Nowhere in JavaScript. It is in an **httpOnly cookie**, so a script injected by XSS cannot read it. axios sends it with `withCredentials`.
- **How do sockets authenticate if JS cannot read the cookie?** The client asks `GET /api/auth/socket-token`, which returns a JWT valid for **2 minutes**, and passes it on connect. The server verifies it, and the socket can only join rooms of boards the user belongs to.
- **What is an optimistic update?** The card moves on screen before the server answers. If the server says no, the cache is restored and a toast explains why.
- **What does the service worker cache?** App files, plus board reads with network-first. It **never** caches `/api/auth/*`, and logout deletes the board cache.

---

## 2. Backend (`/server`)

### Structure (what the guide asks for)

`routes/` (URLs and middleware order) → `controllers/` (request in, response out) → `services/` (business logic shared by controllers, rules and jobs) → `models/` (Mongoose). Plus `middleware/`, `config/`, `validators/`, `jobs/`, `sockets/`, `docs/`, `bootstrap/`.

### What we use and why

| Tech | What it does here | Why we chose it |
|---|---|---|
| **Node.js + Express 5** | REST API | Required by the course; Express 5 passes async errors to the error handler |
| **Mongoose 9** | Schemas, validation, queries, aggregation | Required; schema rules at the database layer |
| **zod 4** | Validates every body, query and URL param (`validators/`, `middleware/validate.js`) | One schema per input. We also **generate the API docs from it** |
| **jsonwebtoken** | Session token in the cookie; 2-minute socket token | Stateless auth; the session lasts 7 days |
| **bcryptjs** | Password hashes (cost 12), sign-in code hashes (cost 10) | Slow on purpose; a leaked database does not reveal passwords |
| **cookie-parser** | Reads the session cookie | httpOnly cookie auth |
| **helmet** | Secure HTTP headers | Required by the guide |
| **cors** + origin check | Only our client origins may call the API with cookies | Required; blocks other sites from using a logged-in browser |
| **express-rate-limit + rate-limit-redis** | 429 on too many logins, codes, uploads, AI calls, public share views | Stops password guessing and floods; counters live in Redis so they hold across servers |
| **socket.io** | Rooms per board and per user; live cursors, typing, standup | Real-time without page refresh |
| **ioredis** | Redis connection | Cache, rate-limit counters, job queue |
| **bullmq** | Background job queue: mail, digest, ai, export | Slow or fragile work leaves the request; 3 attempts with exponential backoff; admin Retry |
| **node-cron** | Every 15 min: due-soon reminders. Daily 09:00 IST: overdue | Scheduled work; now it only **queues** mail jobs |
| **multer + cloudinary** | Uploads (JPG, PNG, WEBP, PDF; 5 MB) streamed to Cloudinary | Render has no permanent disk. We also check the file's real signature bytes |
| **nodemailer** + HTTP email API | Mail for 2FA codes, resets, reminders | Render's free tier blocks SMTP ports, so production mail goes over HTTP |
| **Gemini API** (REST) | AI card breakdown and standup summary | Free tier; JSON-schema output, validated with zod |
| **pino** | Structured JSON request log with a request id | Find one request's whole story in the logs |
| **swagger-ui-express** | Interactive docs at `/api/docs` | Required for the API documentation feature |
| **mongodb-memory-server** | A throwaway MongoDB for tests and local runs without `MONGO_URI` | Tests never touch a real database |
| **Jest + Supertest** | 260+ API tests | Tests the real Express app end to end |
| **ESLint** | Lint | Code quality in CI |

> **Fix before the viva:** `morgan` is in `server/package.json` but nothing uses it (logging is `pino`). The guide says a library that is never used earns no marks. Remove it (`npm uninstall morgan`), or be ready to say why it is listed.

### Security, layer by layer

| Threat | Our defence |
|---|---|
| Stolen session through XSS | httpOnly cookie; `secure` and `sameSite=none` in production |
| Password guessing | 5 failed logins per 15 min per IP → 429; bcrypt cost 12; at least 8 characters |
| Reading other teams' data (IDOR) | Every board route runs `requireBoardMember`; search filters by *my boards* **inside** the query; tests cover it |
| Wrong role doing writes | `requireBoardRole('editor'/'owner')` on the server; viewers get 403 even if they hack the UI |
| Bad input | zod on every route; Mongoose validation as a second layer |
| Fake GitHub requests | HMAC-SHA256 of the **raw body** with the board's secret, compared with `crypto.timingSafeEqual` |
| Leaking data via share links | Random 192-bit token; the public response has initials only, no emails, ids, descriptions or invite code |
| Second factor | 6-digit code, bcrypt-hashed, 10-minute life, locks after 5 tries; **no cookie is set until the code is right** |
| Reset links | Stored as a SHA-256 hash, 30 minutes, single use |
| Prompt injection into AI | Task text sent as delimited data; output must match a JSON schema; nothing saved until the user accepts |
| Secrets in git | Only environment variables; `.env` is gitignored; `.env.example` lists names only |

### Likely questions

- **Why a services layer?** The same logic (move a task, notify, record history) is used by controllers, automation rules, the GitHub webhook and jobs. Keeping it in one place stops them from drifting apart.
- **What is the event bus?** `services/events.js`. A move emits `task:moved`; rules and flow-cache clearing subscribe. Controllers do not need to know about rules. A **depth counter** stops rule A and rule B from triggering each other forever.
- **Cron vs BullMQ?** Cron decides **when** (every 15 minutes). BullMQ decides **how the work runs** (retries, backoff, a failed list, Retry). Cron now only adds jobs to the queue.
- **What if Redis is missing?** The cache falls back to memory, rate limits to memory, and the queue to an inline runner with the same interface. The Jobs page shows which mode is running.
- **What if the server restarts mid-job?** With Redis, the job's lock expires, BullMQ marks it stalled and runs it again, so a job can run twice; mail jobs are safe to repeat.
- **Why is the webhook mounted before `express.json()`?** The signature covers the exact bytes GitHub sent. Once JSON is parsed and re-serialised, the bytes can differ and the check fails.
- **How does the forecast work?** Monte Carlo: take daily finish counts from the last 30 days, and simulate 10,000 futures by drawing random past days until the remaining tasks are done. Report the day reached in 50%, 85% and 95% of runs. It unlocks after 10 finished tasks across 5 days. A seeded random generator makes tests repeatable.
- **Status codes we use:** 200, 201 created, 202 queued, 204 no content, 400 validation, 401 not signed in, 403 wrong role, 404, 409 conflict (dependency loop, duplicate), 413 file too large, 415 wrong file type, 422 not enough data for a forecast, 429 too many requests, 502 bad AI reply, 503 service not configured.

---

## 3. Database (MongoDB Atlas + Mongoose)

### The 10 collections

| Collection | Key fields | Relationships | Why it exists |
|---|---|---|---|
| **User** | name, email, passwordHash, role (user/admin), twoFactorEnabled | — | Accounts and platform role |
| **Board** | name, key (e.g. `TF`), inviteCode, **members[]** (user + role), **columns[]** (name, isDone, wipLimit), shareToken, githubSecret | members → User | The team space. Members and columns are **embedded** |
| **Task** | board, column, number, title, description, priority, due, labels, order, assignees, **blockedBy**, completedAt, attachments | → Board, → User, → Task | The work items |
| **Transition** | board, task, fromCol, toCol, at, actor | → Board, → Task, → User | Append-only move history: replay, charts, forecast |
| **Rule** | board, trigger, actions[], enabled, runCount | → Board | Automation rules |
| **Comment** | task, board, author, body, mentions | → Task, → User | Discussion on a task |
| **Activity** | board, actor, verb, task, meta | → Board, → User | The board's history feed |
| **Notification** | user, type, task, board, actor, read | → User, → Task | The bell, delivered live to `user:<id>` |
| **OtpChallenge** | user, codeHash, attempts, expiresAt | → User | 2FA codes; deleted automatically when expired |
| **ResetToken** | user, tokenHash, expiresAt | → User | Password reset, single use |

(Relationship diagram: README, "Database design".)

### Embed or reference? (a classic viva question)

- **Embedded:** columns and members inside Board. They are small and bounded (a board has at most 50 members), always read with the board, and never needed on their own. One read gets the whole board.
- **Referenced:** tasks, comments, notifications, transitions, activity. They grow without limit and are queried on their own (my tasks, a task's comments, moves in a date range). Embedding them would push a board past MongoDB's 16 MB document limit.

### Indexes and why

| Index | Serves |
|---|---|
| Task `{board, column, order}` | Drawing a board in order |
| Task `{board, number}` **unique** | Keys like `TF-12` never repeat |
| Task `{board, due}`, `{assignees}` | Calendar, reminders, My tasks |
| Task text index (title ×10, labels ×5, description ×1) | Ranked search in Ctrl+K |
| Board `{members.user}` | "Boards I belong to" |
| Board `{shareToken}` unique, partial (strings only) | Public link lookup; many boards can have no link |
| Transition `{board, at}` | Flow charts and replay over a time range |
| Activity `{board, createdAt}`, Comment `{task, createdAt}`, Notification `{user, createdAt}` | Newest-first feeds |
| Rule `{board, enabled}` | Finding active rules on each move |
| OtpChallenge and ResetToken: TTL on `expiresAt` | MongoDB deletes expired rows itself |

### Aggregation (the data visualisation feature)

- **Dashboard:** one pipeline with `$facet` computes totals, tasks per column, per priority, and workload per person (`$unwind` assignees, then `$group`) in a single trip.
- **Admin:** sign-ups per day with `$group` on `$dateToString`.
- **Flow:** transitions grouped by day and column, with running totals, to draw the cumulative flow diagram.

Results are cached in Redis under `board:<id>:…` and cleared on every write, so a response says `X-Cache: HIT` or `MISS`.

### Validation in two places

zod in the API rejects bad input with field messages (400). Mongoose schema rules (`required`, `match`, `min`/`max`, enums) are the last line of defence, for example a board key must be 2–5 capital letters.

### Likely questions

- **Why MongoDB and not SQL?** A board, its columns and members are one document that the app reads as a whole, which fits a document store. The course is MERN. Where we need relationships we use references and indexes.
- **Why a separate Transition collection instead of using Activity?** Activity stores column *names* as text, so a rename breaks history, and it has no index for time ranges. Transition stores column *ids*, is append-only, and is indexed on `{board, at}`.
- **What if two people change the same thing at once?** Task numbers come from an atomic `$inc` on the board, so two new tasks can never get the same key, and a unique index backs that up. Automation and GitHub moves update only if the card is still in the column they read (`findOneAndUpdate({_id, column: from})`), so a stale move changes nothing. Two people dragging the same card is last-write-wins; the socket event then puts every screen on the final position.
- **How do you remove stale 2FA codes?** A TTL index on `expiresAt`: MongoDB deletes them automatically.

---

## 4. Deployment, testing and tooling

| Item | Detail |
|---|---|
| Hosting | Client on **Vercel** (`client/vercel.json`), API on **Render** (`render.yaml`), DB on **MongoDB Atlas** |
| Admin account | Created on start from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if missing; the password is never overwritten. No demo data is ever seeded |
| Docker | `docker-compose.yml` runs Mongo, Redis, API and web with one command |
| CI | GitHub Actions (`.github/workflows/ci.yml`): lint, tests, build on every push |
| Tests | `cd server && npm test` (260+ tests); `npm run test:coverage` for the report |
| API docs | `/api/docs` (interactive), `/api/docs.json` |

---

## 5. Things to admit honestly if asked

- **The forecast is locked** until a board has 10 finished tasks across 5 days. We show progress instead of fake numbers.
- **Voice** works in Chrome and Edge only; typing is the fallback.
- **Standup sessions** live in server memory, so a restart ends a running standup.
- **Without `REDIS_URL`** jobs run inline and are lost on restart; the Jobs page says so.
- **AI** needs `GEMINI_API_KEY`; without it, the button says so and the standup uses a plain summary.
- **Next steps:** Google sign-in, a calendar feed, auto-scheduling tasks around deadlines.
