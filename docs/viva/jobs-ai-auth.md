# Viva notes: job queue, AI, email 2FA and password reset (F5, F6, F7)

## Five questions

**1. What happens to a job if the server restarts while it is running?**
With Redis (BullMQ), the job is stored in Redis, not in the server. A worker holds a lock on the job it is running and renews it. If the server dies, the lock expires. BullMQ checks for stalled jobs every 30 seconds and puts the job back in the queue (once; `maxStalledCount: 1`). Another worker, or the same one after restart, runs it again. So a job can run twice, and a mail job should be safe to repeat. Without `REDIS_URL` the inline runner keeps jobs in memory, so they are lost on restart. The Jobs page says which mode is running.

**2. Why exponential backoff and not a fixed wait?**
Failures are usually temporary (provider outage, rate limit). A fixed short wait hammers a service that is already struggling. Doubling the wait (2 s, 4 s, then fail) gives it time to recover and costs little. After 3 attempts the job goes to the failed list with its error, so an admin can fix the cause (for example a revoked API key) and press Retry. A manual retry resets the attempt count.

**3. Why hash the sign-in code, and why no cookie before the second step?**
The code is stored as a bcrypt hash, so a database leak does not reveal live codes. A 6-digit code has only a million values, so hashing alone is weak. The real protection is 5 attempts per code (counted atomically in one database update, so parallel guesses cannot beat it), a 10-minute expiry, and a per-IP limiter. No cookie is set after the password step. The password alone is not proof of who you are once 2FA is on. If we issued the session first and "checked the code later", every API call would already be authorised.

**4. How do you stop a task title from hijacking the AI?**
Task text goes to the model only as JSON data between two markers that contain a random token created per request, so a title cannot imitate the closing marker. The instructions say the data is untrusted and must never be obeyed. The answer is constrained by a JSON schema and checked again with zod. Nothing is saved by the AI call: the user sees the suggestions and ticks the ones to keep. They are shown as plain text, never as HTML. The worst case of a successful injection is a silly suggestion the user does not tick.

**5. How is a reset token kept safe and single use?**
The token is 32 random bytes and only the email contains it. The database stores its SHA-256 hash, so a leaked database cannot be used to reset passwords. A hash is enough here because the token is random and long, unlike a password. Redeeming means deleting the row with one atomic `findOneAndDelete`, so two requests with the same link cannot both win. It expires after 30 minutes, a newer request replaces older links, and "forgot" answers 204 for every address so nobody can test which emails have accounts.

## Choices worth knowing
- **Retry policy is shared**: 3 attempts, exponential backoff from 2 s, keep the last 100 completed and 200 failed jobs.
- **Sign-in codes and reset links** use `removeOnComplete: true`, so a finished job does not leave the code in Redis. The Jobs console never returns job data (no addresses or bodies), only name, label (the subject), state, attempts and the error.
- **Why queue mail at all**: Render's free tier blocks SMTP, and a mail provider call can be slow or fail. The request returns at once and the worker retries.
- **AI runs inside the request** with a 20 s timeout, because the person is waiting for the answer. The `ai` and `export` queues exist and show in the console but nothing produces jobs for them yet.
- **Standup digest fallback**: with no key (or any AI failure) the digest is built from the Transition ledger and returns `ai: false`. "Done" = the task's latest move went into a Done column and it is still there. "Doing" = it moved forward into a working column and is still open. "Blocked" = open and waiting on a task that is not finished.

## Spike: BullMQ on a free Redis (desk research, not measured against a hosted Redis)

Not tested against Upstash, Redis Cloud or Render Key Value: no Redis was available on the build machine, so the BullMQ code path has been written against the docs and type definitions, but not run. Test it with a real Redis before the demo.

| Question | Finding |
|---|---|
| Does BullMQ poll? | Workers wait on blocking Redis commands and wake when jobs arrive, but they also run timers (stalled-job check every 30 s, delayed-job promotion) and re-issue the blocking call after `drainDelay` seconds. Default is 5. An idle queue is never free. |
| Upstash | Bills per command, so an idle worker still costs commands. Mitigate with a higher `drainDelay` (we default to 10 s, env `QUEUE_DRAIN_DELAY`), one worker, few queues. Check the current free allowance before choosing it. |
| Redis Cloud free tier | A fixed memory budget and a normal Redis server, not per-command billing. BullMQ wants the `noeviction` policy, otherwise Redis may drop job keys. Confirm the policy in the dashboard. |
| Render free web service | Sleeps after inactivity, and workers live in the same process. While asleep no jobs run; they wait in Redis and start when the service wakes (the stalled check recovers anything that was mid-run). Mitigate with a keep-warm ping before the demo. |
| Fallback | No `REDIS_URL` means the inline runner with the same interface, retries and console. It is what runs in tests and local dev. |

Recommendation: Redis Cloud free for the demo; keep `QUEUE_DRAIN_DELAY` at 10 or more; ping the API before presenting.
