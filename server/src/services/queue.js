import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env.js';

// Background jobs. Two backends behind one interface:
//   - "redis":  BullMQ (durable, survives restarts, stalled-job recovery) when REDIS_URL is set.
//   - "inline": an in-process runner with the same retry rules, for local dev and tests.
// Producers call enqueue(); each queue has one processor registered with process().
//
// Interface (both backends):
//   enqueue(queue, name, payload, { label, sensitive }) -> { id }
//   process(queue, handler)         handler(payload, job) may throw to trigger a retry
//   snapshot()                      -> [{ name, counts, jobs: [...] }] for the Jobs console
//   retry(queue, id)                -> 'ok' | 'not-found' | 'not-failed'
//   onUpdate(listener)              listener({ queue, job }) on every state change
//   idle()                          resolves when the inline runner has nothing left to do (tests)

export const QUEUES = ['mail', 'digest', 'ai', 'export'];
export const ATTEMPTS = 3;
export const KEEP_COMPLETED = 100;
export const KEEP_FAILED = 200;
const LIST_LIMIT = 25; // jobs shown per state in the console

// Exponential backoff: delay, 2x delay, 4x delay ... Tests shrink the delay.
export const queueConfig = {
  backoffMs: 2000,
  // BullMQ workers poll Redis; a longer drainDelay (seconds) means fewer commands on metered free tiers.
  drainDelaySec: Number(process.env.QUEUE_DRAIN_DELAY) || 10,
};

const backoffFor = (attemptsMade) => queueConfig.backoffMs * 2 ** (attemptsMade - 1);

// ---------------------------------------------------------------------------------------------
// Inline backend
// ---------------------------------------------------------------------------------------------
function createInline() {
  const state = Object.fromEntries(QUEUES.map((q) => [q, { jobs: new Map(), handler: null, running: false, seq: 0 }]));
  const listeners = new Set();
  const timers = new Set();

  const view = (job) => ({
    id: job.id,
    name: job.name,
    label: job.label,
    state: job.state,
    attemptsMade: job.attemptsMade,
    attempts: ATTEMPTS,
    failedReason: job.failedReason,
    timestamp: job.timestamp,
    nextRunAt: job.state === 'delayed' ? job.runAt : null,
  });
  const touch = (queue, job) => listeners.forEach((fn) => fn({ queue, job: view(job) }));

  // Keeps only the newest `keep` jobs of a finished state (the "removeOnComplete: 100" rule).
  const trim = (q, finalState, keep) => {
    const finished = [...q.jobs.values()].filter((j) => j.state === finalState).sort((a, b) => b.finishedAt - a.finishedAt);
    finished.slice(keep).forEach((j) => q.jobs.delete(j.id));
  };

  async function runOne(name, q, job) {
    job.state = 'active';
    touch(name, job);
    try {
      await q.handler(job.payload, view(job));
      job.attemptsMade += 1;
      job.state = 'completed';
      job.finishedAt = Date.now();
      if (job.sensitive) q.jobs.delete(job.id);
      else trim(q, 'completed', KEEP_COMPLETED);
    } catch (err) {
      job.attemptsMade += 1;
      job.failedReason = String(err?.message || err).slice(0, 300);
      if (job.attemptsMade < ATTEMPTS) {
        const delay = backoffFor(job.attemptsMade);
        job.state = 'delayed';
        job.runAt = Date.now() + delay;
        const timer = setTimeout(() => {
          timers.delete(timer);
          job.state = 'waiting';
          touch(name, job);
          pump(name);
        }, delay);
        timer.unref?.();
        timers.add(timer);
      } else {
        job.state = 'failed';
        job.finishedAt = Date.now();
        trim(q, 'failed', KEEP_FAILED);
      }
    }
    touch(name, job);
  }

  // One job at a time per queue; picks up anything already waiting when a processor is registered.
  function pump(name) {
    const q = state[name];
    if (q.running || !q.handler) return;
    q.running = true;
    setImmediate(async () => {
      try {
        for (;;) {
          const next = [...q.jobs.values()].find((j) => j.state === 'waiting');
          if (!next) break;
          await runOne(name, q, next);
        }
      } finally {
        q.running = false;
      }
    });
  }

  return {
    mode: 'inline',
    enqueue(name, jobName, payload, { label = '', sensitive = false } = {}) {
      const q = state[name];
      if (!q) throw new Error(`Unknown queue ${name}`);
      q.seq += 1;
      const job = { id: String(q.seq), name: jobName, label, payload, sensitive, state: 'waiting', attemptsMade: 0, failedReason: null, timestamp: Date.now(), runAt: null, finishedAt: 0 };
      q.jobs.set(job.id, job);
      touch(name, job);
      pump(name);
      return Promise.resolve({ id: job.id });
    },
    process(name, handler) {
      state[name].handler = handler;
      pump(name);
    },
    async snapshot() {
      return QUEUES.map((name) => {
        const all = [...state[name].jobs.values()];
        const count = (s) => all.filter((j) => j.state === s).length;
        const counts = { waiting: count('waiting'), active: count('active'), delayed: count('delayed'), completed: count('completed'), failed: count('failed') };
        const jobs = all.sort((a, b) => b.timestamp - a.timestamp).slice(0, LIST_LIMIT * 2).map(view);
        return { name, counts, jobs };
      });
    },
    async retry(name, id) {
      const job = state[name]?.jobs.get(String(id));
      if (!job) return 'not-found';
      if (job.state !== 'failed') return 'not-failed';
      job.state = 'waiting';
      job.attemptsMade = 0; // a manual retry gets a fresh set of attempts
      job.failedReason = null;
      touch(name, job);
      pump(name);
      return 'ok';
    },
    onUpdate(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async idle() {
      const busy = () => QUEUES.some((n) => state[n].running || (state[n].handler && [...state[n].jobs.values()].some((j) => j.state === 'waiting')) || [...state[n].jobs.values()].some((j) => j.state === 'delayed' || j.state === 'active'));
      for (let i = 0; i < 500 && busy(); i += 1) await new Promise((r) => setTimeout(r, 4));
    },
    async close() {
      timers.forEach(clearTimeout);
      timers.clear();
    },
    _reset() {
      timers.forEach(clearTimeout);
      timers.clear();
      for (const n of QUEUES) Object.assign(state[n], { jobs: new Map(), handler: null, running: false, seq: 0 });
      listeners.clear();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// BullMQ backend (Redis)
// ---------------------------------------------------------------------------------------------
function createBull(url) {
  // BullMQ needs maxRetriesPerRequest: null (it uses blocking commands). Workers duplicate this connection.
  const connection = new Redis(url, { maxRetriesPerRequest: null });
  connection.on('error', (err) => console.error('[queue] redis:', err.message));
  const base = { connection, prefix: 'tf' };
  const queues = {};
  const workers = [];
  const listeners = new Set();

  const defaultJobOptions = () => ({
    attempts: ATTEMPTS,
    backoff: { type: 'exponential', delay: queueConfig.backoffMs },
    removeOnComplete: KEEP_COMPLETED,
    removeOnFail: KEEP_FAILED,
  });
  const getQueue = (name) => {
    if (!QUEUES.includes(name)) throw new Error(`Unknown queue ${name}`);
    queues[name] ??= new Queue(name, { ...base, defaultJobOptions: defaultJobOptions() });
    return queues[name];
  };

  const view = (job, jobState) => ({
    id: String(job.id),
    name: job.name,
    label: job.data?.label || '',
    state: jobState,
    attemptsMade: job.attemptsMade,
    attempts: job.opts?.attempts ?? ATTEMPTS,
    failedReason: job.failedReason || null,
    timestamp: job.timestamp,
    nextRunAt: jobState === 'delayed' ? (job.processedOn || job.timestamp) + (job.delay || 0) : null,
  });
  const touch = (queue, job, jobState) => listeners.forEach((fn) => fn({ queue, job: view(job, jobState) }));

  return {
    mode: 'redis',
    async enqueue(name, jobName, payload, { label = '', sensitive = false } = {}) {
      const opts = sensitive ? { removeOnComplete: true } : {}; // codes and reset links do not linger in Redis after sending
      const job = await getQueue(name).add(jobName, { label, payload }, opts);
      touch(name, job, 'waiting');
      return { id: String(job.id) };
    },
    process(name, handler) {
      getQueue(name); // make sure the queue exists
      const worker = new Worker(name, async (job) => handler(job.data.payload, view(job, 'active')), {
        ...base,
        concurrency: 4,
        drainDelay: queueConfig.drainDelaySec,
        // Stalled jobs (the process died mid-run) are detected every 30 s and put back in the queue once.
        stalledInterval: 30000,
        maxStalledCount: 1,
      });
      worker.on('active', (job) => touch(name, job, 'active'));
      worker.on('completed', (job) => touch(name, job, 'completed'));
      worker.on('failed', (job, err) => {
        if (!job) return;
        job.failedReason ||= err?.message;
        touch(name, job, job.attemptsMade < (job.opts?.attempts ?? ATTEMPTS) ? 'delayed' : 'failed');
      });
      worker.on('error', (err) => console.error(`[queue:${name}]`, err.message));
      workers.push(worker);
    },
    async snapshot() {
      return Promise.all(
        QUEUES.map(async (name) => {
          const q = getQueue(name);
          const counts = await q.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed');
          const states = ['active', 'waiting', 'delayed', 'failed', 'completed'];
          const groups = await Promise.all(states.map((s) => q.getJobs([s], 0, LIST_LIMIT - 1, false)));
          const jobs = groups
            .flatMap((list, i) => list.filter(Boolean).map((job) => view(job, states[i])))
            .sort((a, b) => b.timestamp - a.timestamp);
          return { name, counts, jobs };
        }),
      );
    },
    async retry(name, id) {
      const job = await getQueue(name).getJob(String(id));
      if (!job) return 'not-found';
      if ((await job.getState()) !== 'failed') return 'not-failed';
      await job.retry('failed', { resetAttemptsMade: true });
      touch(name, job, 'waiting');
      return 'ok';
    },
    onUpdate(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async idle() {},
    async close() {
      await Promise.all(workers.map((w) => w.close()));
      await Promise.all(Object.values(queues).map((q) => q.close()));
      connection.disconnect();
    },
  };
}

export const queues = env.redisUrl ? createBull(env.redisUrl) : createInline();
