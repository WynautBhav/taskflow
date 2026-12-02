# Viva: ops (F11 PWA, F12 Docker, CI, API docs)

**1. What does the service worker cache, and what must it never cache?**
It precaches the built app (JS, CSS, icons, the HTML shell), so TaskFlow opens with no network. For data it caches only `GET /api/boards*` in a cache called `tf-api`, network first (4 s timeout), entries older than 5 minutes are dropped. It never touches `/api/auth/*` (login, 2FA, reset, session): those are network only, so a password or code is never stored. Logout deletes `tf-api`, otherwise the next person on a shared laptop could open the last person's boards offline.

**2. Why network first and not cache first for board data?**
Cache first would show old boards even when the network is fine. Network first gives live data when online and falls back to the last copy only when the request fails. The 5-minute limit keeps that copy from being very old.

**3. Why generate the API docs from the zod schemas?**
The validators already decide what the server accepts. Building the OpenAPI document from them means the docs cannot drift from the code: change a limit in `schemas.js` and `/api/docs` changes with it. A test also walks the Express router and fails if a route exists that the docs do not list.

**4. What runs on a pull request and what runs on main?**
Both run the same checks in parallel: server lint and tests (with a coverage report saved as an artifact), client lint and build (and a check that the manifest and service worker were produced), and a build of both Docker images. Only a push to main can run the last job, which calls the Render deploy hook, and it skips quietly if the secret is not set.

**5. What does `docker compose up` start, and why is Redis set to `noeviction`?**
Four containers: MongoDB, Redis, the API and nginx serving the built client on port 8080 (nginx also forwards `/api` and the websocket to the API). The API starts only after Mongo and Redis report healthy. Redis holds the job queue and rate limits. With the default memory policy Redis may delete keys when full, which would silently lose queued jobs, so it is set to refuse writes instead (`noeviction`).
