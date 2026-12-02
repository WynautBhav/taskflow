# TaskFlow team split and viva notes

Course CS1237. Every member must be able to explain any part of the code, and every member must commit from their own GitHub account. This file shows who owns what, what each person should explain, and the questions a professor is likely to ask.

| Part | Member | Roll no. | GitHub | Area |
|---|---|---|---|---|
| A | TODO(team): Member A name | TODO(team) | TODO(team): @handle | Server core |
| B | TODO(team): Member B name | TODO(team) | TODO(team): @handle | Real-time and advanced features |
| C | TODO(team): Member C name | TODO(team) | TODO(team): @handle | Client |

Repository: https://github.com/WynautBhav/taskflow

Test facts anyone may be asked: `cd server && npm test` runs 6 suites and 48 tests, all passing. Coverage is 78.68% statements and 82.2% lines.

---

## Part A: Server core

Models, auth, RBAC middleware, validation, error handling, tests.

### Files owned

| Area | Files (under `server/`) |
|---|---|
| App setup | `src/app.js`, `src/index.js`, `src/config/env.js`, `src/config/db.js` |
| Models | `src/models/User.js`, `Board.js`, `Task.js`, `Comment.js`, `Notification.js`, `Activity.js` |
| Auth | `src/controllers/authController.js`, `src/middleware/auth.js`, `src/routes/authRoutes.js` |
| RBAC | `src/middleware/board.js`, `src/controllers/adminController.js` (roles and lists), `src/routes/adminRoutes.js` |
| Validation | `src/validators/schemas.js`, `src/middleware/validate.js` |
| Errors | `src/middleware/errorHandler.js`, `src/utils/AppError.js`, `src/utils/asyncHandler.js` |
| Core CRUD | `src/controllers/boardController.js`, `taskController.js`, `meController.js`, `src/routes/boardRoutes.js`, `meRoutes.js` |
| Demo data | `src/utils/seed.js` |
| Tests | `tests/setup.js`, `auth.test.js`, `boards.test.js`, `tasks.test.js`, `admin.test.js` |

### What to explain

- The request path: route, then `requireAuth`, then `validate`, then `requireBoardMember`, then `requireBoardRole`, then the controller.
- Two levels of roles and how `req.boardRole` is set.
- Why some data is embedded and some is in its own collection.
- How the tests boot the app: in-memory MongoDB, `seed()`, Supertest agents that keep the cookie.

### Likely questions

**1. How is a password stored and checked?**
With `bcryptjs`, cost 12 (`User.hashPassword`). Login uses `user.checkPassword`, which calls `bcrypt.compare`. The `passwordHash` field has `select: false`, so a normal query never returns it. Login asks for it with `select('+passwordHash')`. Unknown email and wrong password give the same 401 message, so nobody can probe which emails exist.

**2. Where is the JWT stored and why?**
In an httpOnly cookie named `tf_token`, for 7 days. JavaScript cannot read an httpOnly cookie, so an XSS bug cannot steal the token. In production the cookie is `Secure` and `SameSite=None` (the API is on another domain than the page). In development it is `SameSite=Lax`. `requireAuth` loads the user from the database on every request, so a deleted user or a changed role takes effect at once.

**3. Explain the roles.**
The platform role is `User.role` (`user` or `admin`) and is checked by `requireRole('admin')` on `/api/admin`. The board role is `Board.members[].role` (`owner`, `editor`, `viewer`). `requireBoardMember` loads the board and sets `req.boardRole`. `requireBoardRole(min)` compares ranks (viewer 1, editor 2, owner 3). A platform admin who is not a member gets `admin-readonly`, which passes every read and fails every write with 403.

**4. What is IDOR and how do you stop it?**
IDOR means changing an id in the URL to reach someone else's data. In `taskController.js`, `loadTask` runs `Task.findOne({ _id: taskId, board: req.board._id })`, so a task is only found through its own board. `moveTask` checks the target column is on the same board. `markRead` updates with `{ _id, user: me }`, so another user's notification returns 404. The test "a task from board A is 404 through board B for every task route" covers this.

**5. How does validation work, and what does a failure look like?**
Each route calls `validate({ params, query, body })` with a zod schema from `validators/schemas.js`. The parsed (cleaned) values replace `req.body`, `req.query` and `req.params`, and unknown body fields are dropped. A failure becomes a 400 with `{ message, errors: { field: message } }`. Mongoose validation is a second layer. The central error handler turns Mongoose `ValidationError` and `CastError` into 400, a duplicate key (code 11000) into 409, and upload size errors into 413. In production a 500 shows a generic message.

**6. Is there CSRF protection?**
There is no CSRF token. The defence is an Origin check in `server/src/app.js`: every non-GET request under `/api` whose `Origin` header is not in `CLIENT_ORIGIN` gets 403. That covers the multipart attachment upload too, even though the production cookie is `SameSite=None`. CORS is a second layer. A request with no `Origin` header (curl, tests) is not blocked, so the check protects browsers. The test is in `server/tests/boards.test.js`.

**7. Why are members and columns embedded, but tasks are not?**
Members (at most 50) and columns (at most 12) are small and always read with the board, so embedding saves queries; the model validates those limits. Tasks, comments, notifications and activity grow without limit and are queried alone, so they are separate collections with indexes. `Task.column` stores the id of an embedded column. Activity stores a small snapshot of the task so the feed survives deletion.

**8. Two people create a task at the same moment. Can they get the same number?**
No. `createTask` increments the board's `nextNumber` with one atomic `findOneAndUpdate` and uses the value from before the update. A unique index on `{ board, number }` is the safety net. Joining a board uses a conditional `$push` (`'members.user': { $ne: userId }`) so a double click cannot add someone twice.

---

## Part B: Real-time and advanced features

Sockets, notifications, cron, cache, rate limits, uploads, dashboard aggregation, deployment.

### Files owned

| Area | Files |
|---|---|
| Sockets | `server/src/sockets/index.js`, `server/src/services/activity.js` |
| Notifications and mail | `server/src/services/notify.js`, `server/src/services/mailer.js` |
| Cron | `server/src/jobs/cron.js` |
| Cache | `server/src/services/cache.js`, `server/src/config/redis.js` |
| Rate limits | `server/src/middleware/rateLimiters.js` |
| Uploads | `server/src/middleware/upload.js`, `server/src/services/files.js`, `server/src/config/cloudinary.js` |
| Aggregation | `server/src/controllers/dashboardController.js`, `stats` in `adminController.js` |
| Deployment | `render.yaml`, `client/vercel.json`, both `.env.example` files |
| Tests | `server/tests/cron.test.js`, `server/tests/rateLimit.test.js` |
| Client side of live features | `client/src/hooks/useLiveSocket.js`, `client/src/lib/socket.js`, `client/src/stores/liveStore.js`, `client/src/components/board/Cursors.jsx` |

### What to explain

- Which events exist, who sends them and who receives them (see the socket table in the README).
- What lives in Redis (cache and rate-limit counters) and what happens without Redis.
- The two cron schedules and why reminders are never sent twice.
- How the three hosted services connect (Vercel rewrite, Render, Atlas).

### Likely questions

**1. How does a card move in one browser show up in another? What about cursors?**
`moveTask` saves the task, then calls `emitToBoard(boardId, 'task:moved', { task, actorId })`. The other browsers are in the room `board:<id>`. The hook `useBoardSocket` puts the task into the TanStack Query cache and flashes the card. The person who moved it is skipped for the toast using `actorId`. Cursors are different: the client sends a 0 to 1 position at most every 40 ms, and the server relays it with `volatile`, so a slow client just drops old positions. Cursors are never saved. Presence comes from `fetchSockets()` on the room.

**2. The cookie is httpOnly and the socket may be on another domain. How is the socket authenticated?**
The page calls `GET /api/auth/socket-token` using the cookie. The server returns a JWT with `typ: 'socket'` that lives 2 minutes. The client sends it in `auth.token` during the handshake, and `io.use` checks it and rejects a session token. The `auth` option is a function, so every reconnect fetches a fresh token. Joining a board room also checks membership; an admin may join to watch.

**3. How does the cache work and when is it cleared?**
`cache.wrap(key, 60, loader)` returns the stored JSON on a hit, or runs the loader and stores the result on a miss. It uses Redis if `REDIS_URL` is set, otherwise an in-memory map. The dashboard key is `board:<id>:dashboard`; admin stats use `admin:stats`. Every task, column, member or board write calls `invalidateBoard`, which deletes the keys for that board and all `admin:` keys. The controller sets `X-Cache: HIT` or `MISS`. If Redis fails, the error is logged and the loader runs.

**4. How does rate limiting work, and why store counters in Redis?**
`express-rate-limit` runs three limiters: auth (5 failed requests per 15 minutes per IP, successful ones are not counted), upload (10 per 10 minutes per user) and a global one (300 per minute). Over the limit the handler returns 429 with a message. With Redis the counters are shared by all server instances. With memory each instance counts alone. `app.set('trust proxy', n)` makes `req.ip` the client address behind the proxies. `n` comes from `TRUST_PROXY` and defaults to 2 in production (Vercel, then Render) and 0 otherwise.

**5. How do you make sure a reminder is sent only once?**
`remind()` claims each task first with `updateOne({ _id, 'reminders.dueSoonAt': null }, { $set: ... })` and checks `modifiedCount`. If another run or another server claimed it already, the count is 0 and the task is skipped. Editing the due date resets both flags, so a new date gets new reminders. The schedules are `*/15 * * * *` (due soon) and `0 9 * * *` (overdue), both in `Asia/Kolkata`. `tests/cron.test.js` checks "once, not twice" and "again after a new due date".

**6. How are uploads kept safe and off the server disk?**
`multer.memoryStorage()` keeps the file in memory, never on disk. The filter allows four MIME types and the limit is 5 MB. The browser's MIME type can be faked, so `sniffMatches` also checks the first bytes (JPEG, PNG, WEBP, PDF signatures). Then at most 10 per task, then `uploadToCloudinary` streams the buffer to folder `taskflow/<boardId>`. The task stores URL, name, size, type and the Cloudinary id; the id is removed from API responses. Deleting a task, file or board calls `destroyFiles`. Without Cloudinary variables the API answers 503.

**7. Explain the dashboard aggregation.**
`compute()` runs one `Task.aggregate` with `$match` on the board and `$facet`. The facets are totals (one `$group` with conditional sums for open, done, overdue, due soon, done this week), tasks by column, tasks by priority, workload (`$unwind` on `assignees`, then `$group`) and a projection of created and completed dates. The 14-day burndown is then worked out in Node from that projection. Day boundaries are in India time (`utils/time.js`). The result is cached for 60 seconds.

**8. How is it deployed, and why does the socket skip the Vercel rewrite?**
The client is on Vercel. `vercel.json` rewrites `/api/*` to Render, so the browser sees one domain and the cookie is first-party. Vercel rewrites cannot carry WebSockets, so Socket.IO connects directly to Render using `VITE_SOCKET_URL`. Render runs `render.yaml` (root `server`, health check `/api/health`, generated `JWT_SECRET`, secrets typed in the dashboard). In production the server refuses to start without `MONGO_URI`, `JWT_SECRET` and `CLIENT_ORIGIN`. `CLIENT_ORIGIN` must contain the Vercel URL for CORS. Demo data is loaded by hand with `npm run seed`, because the server never seeds in production.

---

## Part C: Client

Routing and guards, state (Zustand and TanStack Query), board drag and drop with fractional ordering, the quick-add parser, design.

### Files owned

| Area | Files (under `client/`) |
|---|---|
| Routing and guards | `src/App.jsx`, `src/components/layout/Guards.jsx`, `src/components/layout/AppShell.jsx` |
| State | `src/stores/authStore.js`, `src/stores/liveStore.js`, `src/hooks/useBoards.js`, `src/lib/queryClient.js`, `src/lib/api.js` |
| Board | `src/components/board/BoardLayout.jsx`, `BoardView.jsx`, `TaskCard.jsx`, `TaskDrawer.jsx`, `FlowStrip.jsx`, `TaskBits.jsx` |
| Quick add | `src/lib/quickParse.js`, `src/components/board/QuickAdd.jsx` |
| Pages | `src/pages/` (landing, login, register, home, my tasks, calendar, dashboard, settings, admin, not found) |
| UI parts | `src/components/ui/*` |
| Design | `src/index.css`, `index.html` |
| Build | `vite.config.js`, `package.json` |

### What to explain

- Which route is public, guest-only, protected or admin-only.
- Which data is in Zustand, which is in TanStack Query, and why.
- What happens from the moment a card is dropped until the server answers.
- How `quickParse` turns text into a task.

### Likely questions

**1. How do protected routes work?**
`ProtectedRoute` waits until `useAuth().status` is `ready` (the app calls `/auth/me` once on load), then either renders the page or sends the person to `/login` with the current path in router state. After login the app goes back to that path. `GuestRoute` does the reverse for login and register. `AdminRoute` checks `user.role`. This only hides pages; the server enforces every role again. All pages are lazy loaded with `Suspense`.

**2. Why both Zustand and TanStack Query?**
They hold different kinds of state. TanStack Query holds server data (boards, tasks, dashboard, notifications) with caching, `staleTime` of 20 seconds, retries only for network or 5xx errors, and invalidation after writes. Zustand holds the session user (`authStore`) and fast-changing live state (`liveStore`: cursors, who is online, who is viewing, which cards to flash). Cursor updates would be wasteful in a query cache. Socket events write into the query cache through `upsertTask` and `removeTask`.

**3. How does fractional ordering work?**
Each task has a numeric `order`. New tasks go last with `order = last + 1024`. When you drop a card between two others, `orderBetween(prev, next)` returns the average of their orders (or `prev + 1024` / `next - 1024` at the ends). Only the moved card is written: one `POST .../move` with `{ column, order }`. The list is sorted by column position and then `order`. The limit: there is no rebalancing step, so dropping into the same tiny gap many times would eventually run out of number precision. A real product would renumber the column then.

**4. What is an optimistic update, and how do you roll back?**
When the drag ends, `BoardView` writes the new column and order into the query cache straight away, so the card never jumps back. Then `move.mutate` sends the request, with a snapshot of the old list. If the server refuses, `onError` restores the snapshot and shows a toast with the server's message. On success the server's version of the task replaces the local one and the dashboard, activity and my-tasks queries are refreshed. During the drag itself, a local `items` map previews the card in the new column.

**5. How does the quick-add parser work, and what are its limits?**
`quickParse(text, members)` walks the text once. At the start of a word it tries, in order: `@person` (matches a member's first name or full name by prefix), `#label`, `!priority`, then a date phrase. It collects the tokens with start and end positions and removes them from the title. `QuickAdd.jsx` uses the positions to colour the words. Dates are set to 18:00 in the browser's time zone. It sends a normal create request, so the server validates it again. Limits: a word that begins with a weekday prefix, like "monitor", is read as a date, and only the first date is used.

**6. How do forms, loading, empty and error states work?**
Forms use `react-hook-form` with a zod resolver (login, register, new board, join), so errors show under the field before any request. Server errors come back as `{ message, errors }` and `errorMessage()` / `fieldErrors()` turn them into text. Lists show skeletons while loading, a dashed "No tasks here" style message when empty, and an `ErrorState` with a Retry button when a request fails. Mutations show a toast on success or failure.

**7. How did you handle accessibility and small screens?**
Drag and drop has a keyboard sensor (`sortableKeyboardCoordinates`), so cards can be moved with the keyboard. Dialogs and the task drawer are Radix primitives with titles and descriptions. Presence uses `aria-live`, columns have `aria-label`s, and charts have text labels. The confetti is skipped when the person prefers reduced motion. On a 390 px phone the board scrolls sideways with snap points and the header tabs scroll. The sidebar becomes a menu button.

**8. How does the design hang together?**
All colours are tokens in `src/index.css`: a warm off-white ground (`#f5f3ef`), ink text (`#17161a`), and one flame accent (`#ff5a1f`) used only for progress, "today" and live moments. Headings use Clash Display and body text uses Switzer, both from Fontshare. The column colours get darker toward the right, and Done is the flame colour, so the progress strip reads at a glance. Each person has a hue that colours their avatar and their live cursor. Tailwind 4 reads the same tokens through `@theme`.

---

## How each member commits their own part

The brief says every member must commit from their own GitHub account. Do this once each, before the presentation.

1. Make sure you can push. The repository owner adds each member as a collaborator on GitHub (Settings, Collaborators). Accept the invitation by email.
2. Check who git thinks you are:

   ```bash
   git config user.name
   git config user.email
   ```

   If they are wrong, set them. Use the email that is verified on your GitHub account:

   ```bash
   git config --global user.name "Your Name"
   git config --global user.email "your-github-email@example.com"
   ```

3. Clone and make a branch:

   ```bash
   git clone https://github.com/WynautBhav/taskflow.git
   cd taskflow
   git checkout -b part-a-your-change
   ```

4. Make **one genuine small improvement or doc in your own area**. It must be real and you must be able to explain it. Ideas (pick one, or choose your own):

   | Part | Ideas |
   |---|---|
   | A | Add a test for a case that is not covered yet (for example removing a member also removes them from task assignees). Add a comment that explains `requireBoardRole`. |
   | B | Add a short "how to demo" note for one advanced feature in `docs/`. Add a test for the upload limiter. Add `SMTP_*` variables to `render.yaml`. |
   | C | Fix a wording or empty-state message. Add a quick-add example to `EXAMPLES` in `QuickAdd.jsx`. Add a note about a component in `docs/`. |

5. Check it works, then commit with a clear message and push:

   ```bash
   cd server && npm test          # Part A and B changes
   cd ../client && npm run lint   # Part C changes
   cd ..
   git add <the files you changed>
   git commit -m "Short message that says what and why"
   git push -u origin part-a-your-change
   ```

6. Open a pull request on GitHub and merge it (or push to `main` if your team agrees). Look at the commit list on GitHub and confirm your name and avatar show on your commit. If the commit shows no avatar, your commit email is not linked to your account.

Never commit `.env` files or real keys.

Name placeholders to fill in: member names, roll numbers and GitHub handles in the first table of this file and in the Team table in the README.
