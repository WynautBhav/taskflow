# TaskFlow

A live task board for student teams. Everyone sees the same board the moment it changes, knows what is stuck, and gets an honest answer to "when will it be done?".

Course project for **CS1237 Full Stack Application Development** (MERN + advanced features).

| | |
|---|---|
| Live frontend | TODO(team): Vercel URL |
| Live backend | TODO(team): Render URL (health check: `/api/health`) |
| Slides | [docs/presentation.pdf](docs/presentation.pdf) |
| Viva brief | [docs/viva/PROJECT_BRIEF.pdf](docs/viva/PROJECT_BRIEF.pdf) |
| Full details | [docs/DETAILS.md](docs/DETAILS.md) (every route, socket event and feature in depth) |

## Team

| Member | Roll no. | GitHub | Contribution |
|---|---|---|---|
| Vaibhav Sharma | 2024BTech125 | [WynautBhav](https://github.com/WynautBhav) | Database design (10 Mongoose models), documentation, Docker and CI |
| Adhya Mittal | 2024BTech015 | [aadhya-git](https://github.com/aadhya-git) | Frontend: React app, board, dashboards, analytics UI |
| Vaibhav Sharma | 2024BTech084 | [sharmavaibhav21](https://github.com/sharmavaibhav21) | Backend: Express API, services, sockets, jobs, tests |

## Problem and users

Team project work lives in chats and sheets. Nobody sees the same picture, one person carries the load, blocked work goes unnoticed, and deadlines are guessed.

| Role | Can do |
|---|---|
| **Owner** (per board) | Everything: members, settings, rules, share link, GitHub link, delete |
| **Editor** (per board) | Create, move and finish tasks, comment, attach files, link blockers |
| **Viewer** (per board) | Read only. The server answers 403 to any write |
| **Admin** (platform) | Users, sign-up charts, background job queue |

## Login credentials

The app ships with **no demo data**. Every board and task is created by hand.

| Role | Email | Password |
|---|---|---|
| Admin (created on start from `ADMIN_EMAIL` / `ADMIN_PASSWORD`) | TODO(team) | TODO(team) |
| User (registered on the live site) | TODO(team) | TODO(team) |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router 7, Zustand, TanStack Query, react-hook-form + zod, Tailwind CSS v4, Radix UI, dnd-kit, Recharts, Socket.IO client |
| Backend | Node.js, Express 5, zod validation, JWT in an httpOnly cookie, bcrypt, Helmet, CORS, Socket.IO, BullMQ, node-cron, pino |
| Database | MongoDB Atlas with Mongoose (10 collections) |
| Services | Redis (cache, rate limits, queue), Cloudinary (files), Gemini (AI), an HTTP email API, GitHub webhooks |
| Hosting | Vercel (client), Render (API), MongoDB Atlas (DB) |

## Architecture

```mermaid
flowchart LR
  B["Browser / phone"] --> SPA["React SPA<br/>Vercel"]
  SPA -->|"REST /api (cookie)"| API["Express API + Socket.IO<br/>Render"]
  SPA -.->|"WebSocket, live updates"| API
  GH["GitHub"] -->|"signed webhook"| API
  API --> DB[("MongoDB Atlas")]
  API --> RD[("Redis<br/>cache · limits · queue")]
  RD --> W["BullMQ workers<br/>mail · digest · AI"]
  API --> CL["Cloudinary<br/>files"]
  W --> AI["Gemini<br/>AI"]
  W --> EM["Email API"]
```

One request in short: the browser calls `/api`, Express checks headers, origin, rate limit, session, board role and input, the controller writes MongoDB, records the move history, and Socket.IO pushes the change to everyone on the board.

## Database design

```mermaid
erDiagram
  USER ||--o{ BOARD : "member of (embedded members[])"
  BOARD ||--o{ TASK : has
  BOARD ||--o{ RULE : has
  BOARD ||--o{ ACTIVITY : logs
  TASK ||--o{ COMMENT : has
  TASK ||--o{ TRANSITION : "move history"
  TASK ||--o{ NOTIFICATION : triggers
  TASK }o--o{ TASK : "blockedBy"
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ OTPCHALLENGE : "2FA codes"
  USER ||--o{ RESETTOKEN : "password resets"
```

Columns and members are **embedded** in Board (small, always read together). Tasks, comments, notifications and history are **referenced** (they grow without limit).

## Advanced features

The guide asks for two. We use 17 of the course list's 20. Each solves a real need:

| Feature | What it does | Why we need it | How |
|---|---|---|---|
| Real-time | Live board, cursors, typing, shared standup | A shared board must be shared *now* | Socket.IO rooms per board |
| Background jobs | Mail, digests and AI run off the request | Slow providers must not block users | BullMQ, 3 tries, backoff, Retry |
| AI | Break a card into steps; standup summary | Vague tasks and daily catch-ups | Gemini with a JSON schema, zod-checked |
| 2FA | 6-digit email code at login | Protect accounts | Hashed code, 10 min, 5 tries, no cookie before it |
| Email | Codes, resets, reminders | Users must be told | HTTP email API (Render blocks SMTP) |
| Caching | Dashboards cached, HIT/MISS shown | Heavy aggregations, read often | Redis, cleared on every write |
| Rate limiting | 429 on too many logins, codes, uploads | Stop guessing and floods | express-rate-limit + Redis |
| Scheduled tasks | Due-soon and overdue reminders | People forget deadlines | node-cron queues mail jobs |
| File uploads | Attach JPG, PNG, WEBP, PDF | No disk on the host | multer + Cloudinary, signature check |
| Advanced search | Ctrl+K, typo-tolerant, ranked | Find any task fast | MongoDB text index, weighted |
| Data visualisation | Flow chart, cycle time, forecast | See what is stuck | Aggregation + Recharts, Monte Carlo |
| PWA | Installable, boards open offline | Campus Wi-Fi drops | vite-plugin-pwa (Workbox) |
| API docs | Interactive docs | Explain every endpoint | OpenAPI from zod, `/api/docs` |
| Automated testing | 260+ API tests | Roles are easy to break | Jest + Supertest, in-memory MongoDB |
| Containerisation | Whole stack in one command | Anyone can run it | Docker Compose |
| CI/CD | Lint, test, build on every push | Catch breaks early | GitHub Actions |
| Logging (partial) | JSON request logs with an id | Trace one request | pino |

Plus our own: GitHub commits close cards (HMAC-signed), live QR share link, voice quick add, dependencies with critical path, automation rules, Team workload tab. Details: [docs/DETAILS.md](docs/DETAILS.md).

## Security

JWT in an httpOnly cookie · bcrypt passwords · role checks on every route · zod validation on every input · Helmet and strict CORS · rate limits (429) · 2FA · HMAC-verified webhooks · secrets only in environment variables (`.env` is never committed).

## Run it locally

Needs Node.js 20+. No MongoDB install needed: without `MONGO_URI` the server uses an in-memory database that starts **empty** and resets on restart.

```bash
git clone https://github.com/WynautBhav/taskflow.git
cd taskflow/server && cp .env.example .env && npm install && npm run dev   # API on :5050
cd ../client && npm install && npm run dev                                  # app on :5180
```

Open http://localhost:5180 and register an account. Or run everything with Docker: `docker compose up --build` (app on :8080).

| Command (in `server`) | What it does |
|---|---|
| `npm test` | Run all API tests |
| `npm run test:coverage` | Tests with a coverage report |
| `npm run lint` | Lint |

Environment variables are listed in `server/.env.example` and `client/.env.example` (names only, no real values).

## Deployment

1. **MongoDB Atlas:** create a cluster, copy the connection string (`MONGO_URI`).
2. **Render:** new Blueprint from this repo (`render.yaml`). Fill in `MONGO_URI`, `CLIENT_ORIGIN`, `REDIS_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `GEMINI_API_KEY` and the three `CLOUDINARY_*` keys.
3. **Vercel:** import the repo with root `client`, set `VITE_SOCKET_URL` to the Render URL.
4. Set `CLIENT_ORIGIN` on Render to the Vercel URL, redeploy, then open `/api/health`.

Render's free plan sleeps when idle: open `/api/health` a few minutes before the demo.
