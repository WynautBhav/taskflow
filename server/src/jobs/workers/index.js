import { env } from '../../config/env.js';
import { queues } from '../../services/queue.js';
import { User } from '../../models/User.js';
import { emitToUser } from '../../sockets/index.js';
import { mailWorker } from './mail.js';
import { digestWorker } from './digest.js';

let started = false;

// Admin ids for the live console (looked up at most every 30 s).
let adminCache = { at: 0, ids: [] };
async function adminIds() {
  if (Date.now() - adminCache.at > 30000) {
    adminCache = { at: Date.now(), ids: (await User.find({ role: 'admin' }).select('_id').lean()).map((u) => String(u._id)) };
  }
  return adminCache.ids;
}

// Registers the processors (workers run in this process) and streams every job change to the
// admins' open tabs as `job:update`. Safe to call twice.
export function startWorkers() {
  if (started) return;
  started = true;
  queues.process('mail', mailWorker);
  queues.process('digest', digestWorker);
  queues.onUpdate(async (update) => {
    try {
      for (const id of await adminIds()) emitToUser(id, 'job:update', update);
    } catch (err) {
      console.error('[jobs] job:update failed:', err.message);
    }
  });
  if (!env.isTest) console.log(`[jobs] workers started (${queues.mode} queue)`);
}

export const _resetWorkers = () => {
  started = false;
  adminCache = { at: 0, ids: [] };
};
