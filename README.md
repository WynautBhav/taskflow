# TaskFlow

A live task board for student teams. Everyone sees the same board the moment it changes, knows what is stuck, runs a timed daily standup, and gets a plan for the day.

Course project for **CS1237 Full Stack Application Development** (MERN + advanced features).

| | |
|---|---|
| Live app | https://taskflow-cs1237.vercel.app |
| Live API | https://taskflow-api-4rvg.onrender.com/api/health |
| API docs | https://taskflow-api-4rvg.onrender.com/api/docs |
| Slides · Viva brief | [docs/presentation.pdf](docs/presentation.pdf) · [docs/viva/PROJECT_BRIEF.pdf](docs/viva/PROJECT_BRIEF.pdf) |
| Full details | [docs/DETAILS.md](docs/DETAILS.md) (every route, socket event and feature) |

Render's free plan sleeps when idle. Open the health link a minute before a demo.

## Team

| Member | Roll no. | GitHub | Part |
|---|---|---|---|
| Vaibhav Sharma | 2024BTech125 | [WynautBhav](https://github.com/WynautBhav) | Database (10 Mongoose models), docs, Docker, CI |
| Adhya Mittal | 2024BTech015 | [aadhya-git](https://github.com/aadhya-git) | Frontend: React app, board, dashboards |
| Vaibhav Sharma | 2024BTech084 | [sharmavaibhav21](https://github.com/sharmavaibhav21) | Backend: Express API, sockets, jobs, tests |

## Roles and login

| Role | What they can do | Login |
|---|---|---|
| Admin (platform) | Users, sign-up chart, job queue | `admin@taskflow.app` (password shared with the evaluator) |
| Owner (per board) | Everything on the board: members, rules, share link, GitHub link | Any registered user who creates a board |
| Editor (per board) | Create, move and finish tasks, comment, attach files | Invited by the owner |
| Viewer (per board) | Read only; the server answers 403 to any write | Invited by the owner |

There is no demo data: register on the live site, create a board and invite a teammate by email.

## What it does

| Area | Feature |
|---|---|
| Board | Drag-and-drop columns, live cursors and "who is here", quick add (`@person #label !high fri`) with clickable pickers |
| Tasks | Checklists, comments with `@mention` picker and notifications, files, blockers with critical path |
| Standup | Shared timed turns for the whole board; the speaker talks (live transcript) or types their update; recap of done / doing / blocked per person |
| Plan my day | Your open tasks ordered for today, with a reason for each; uses your standup update (AI, with a computed fallback) |
| Insight | Flow chart, cycle time, Monte Carlo "when will it be done", Team workload tab |
| Extras | GitHub commits close cards (HMAC-signed webhook), public QR share link, voice quick add, automation rules |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router 7, Zustand, TanStack Query, Tailwind CSS v4, Radix UI, dnd-kit, Recharts, Socket.IO client, PWA |
| Backend | Node.js, Express 5, zod, JWT in an httpOnly cookie, bcrypt, Helmet, CORS, Socket.IO, BullMQ, node-cron, pino |
| Database | MongoDB Atlas with Mongoose (10 collections) |
| Services | Gemini (AI), Resend (email), Cloudinary (files), Redis (optional), GitHub webhooks |
| Hosting | Vercel (client) · Render (API) · MongoDB Atlas (DB) |

## Architecture

```mermaid
flowchart LR
  B["Browser / phone"] --> SPA["React SPA (Vercel)"]
  SPA -->|"REST /api, cookie"| API["Express + Socket.IO (Render)"]
  SPA -.->|"WebSocket, live updates"| API
  GH["GitHub"] -->|"signed webhook"| API
  API --> DB[("MongoDB Atlas")]
  API --> J["Jobs: mail, digests, AI"]
  J --> AI["Gemini"]
  J --> EM["Resend"]
  API --> CL["Cloudinary"]
```

A request in short: Express checks headers, origin, rate limit, session, board role and input; the controller writes MongoDB and the move history; Socket.IO pushes the change to everyone on the board.

## Database

```mermaid
erDiagram
  USER ||--o{ BOARD : "member of (embedded)"
  BOARD ||--o{ TASK : has
  BOARD ||--o{ RULE : has
  BOARD ||--o{ ACTIVITY : logs
  TASK ||--o{ COMMENT : has
  TASK ||--o{ TRANSITION : "move history"
  TASK ||--o{ NOTIFICATION : triggers
  TASK }o--o{ TASK : "blockedBy"
  USER ||--o{ OTPCHALLENGE : "2FA codes"
  USER ||--o{ RESETTOKEN : "password resets"
```

Columns and members are embedded in Board (small, read together). Tasks, comments, notifications and history are referenced (they grow without limit).

## Advanced features

The guide asks for two. We use 17 of the course list's 20:

| Feature | How |
|---|---|
| Real-time | Socket.IO room per board: board, cursors, typing, standup |
| AI | Gemini with a JSON schema, checked with zod; task breakdown, standup digest, plan my day |
| Background jobs | BullMQ with retries; runs inline when Redis is not set |
| Scheduled tasks | node-cron: due-soon and overdue reminders |
| 2FA and email | 6-digit email code (hashed, 10 min, 5 tries); Resend HTTP API |
| Caching | Dashboards cached (Redis, or in memory), cleared on every write |
| Rate limiting | 429 on too many logins, codes, uploads and AI calls |
| File uploads | multer + Cloudinary, file signature check |
| Search | Ctrl+K, MongoDB text index, ranked |
| Data visualisation | Aggregations + Recharts, Monte Carlo forecast |
| PWA | Installable; boards open offline |
| API docs | OpenAPI generated from the zod schemas, at `/api/docs` |
| Testing | 269 API tests: Jest + Supertest, in-memory MongoDB |
| Docker · CI/CD | Docker Compose; GitHub Actions lint, test and build on every push |
| Logging (partial) | pino JSON request logs with a request id |

## Security

JWT in an httpOnly cookie · bcrypt · role check on every route · zod on every input · Helmet and strict CORS · rate limits · 2FA · HMAC-verified webhooks · AI input treated as data, never instructions · secrets only in environment variables (`.env` is never committed).

## Run it locally

Needs Node.js 20+. Without `MONGO_URI` the server uses an in-memory database that starts empty.

```bash
git clone https://github.com/WynautBhav/taskflow.git
cd taskflow/server && cp .env.example .env && npm install && npm run dev   # API on :5050
cd ../client && npm install && npm run dev                                  # app on :5180
```

Or everything with Docker: `docker compose up --build` (app on :8080). In `server`: `npm test` runs the tests, `npm run lint` lints. All variables are listed in `server/.env.example` and `client/.env.example`.

## Deployment

1. **Atlas:** create a cluster, allow `0.0.0.0/0`, copy the connection string.
2. **Render:** new Blueprint from this repo (`render.yaml`). Set `MONGO_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `MAIL_FROM`, `GEMINI_API_KEY`; optional `REDIS_URL` and the three `CLOUDINARY_*` keys.
3. **Vercel:** import with root `client`; `client/vercel.json` forwards `/api` to Render; set `VITE_SOCKET_URL` to the Render URL.

The live demo has no Cloudinary keys, so file attachments are off there; everything else runs.
