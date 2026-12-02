import { redis } from '../config/redis.js';

// Read-through cache. Uses Redis when configured, otherwise an in-process Map with TTL.
const memory = new Map();
const stats = { hits: 0, misses: 0 };

async function rawGet(key) {
  if (redis) return redis.get(key);
  const hit = memory.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    memory.delete(key);
    return null;
  }
  return hit.value;
}

async function rawSet(key, value, ttlSeconds) {
  if (redis) return redis.set(key, value, 'EX', ttlSeconds);
  memory.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
  return 'OK';
}

export const cache = {
  backend: () => (redis ? 'redis' : 'memory'),
  stats: () => ({ ...stats, backend: redis ? 'redis' : 'memory' }),

  // Returns { value, hit }. Falls back to the loader when the cache is unreachable.
  async wrap(key, ttlSeconds, loader) {
    try {
      const cached = await rawGet(key);
      if (cached !== null) {
        stats.hits += 1;
        return { value: JSON.parse(cached), hit: true };
      }
    } catch (err) {
      console.error('[cache] read failed:', err.message);
    }
    stats.misses += 1;
    const value = await loader();
    try {
      await rawSet(key, JSON.stringify(value), ttlSeconds);
    } catch (err) {
      console.error('[cache] write failed:', err.message);
    }
    return { value, hit: false };
  },

  // Deletes every key that starts with the prefix.
  async invalidate(prefix) {
    try {
      if (redis) {
        let cursor = '0';
        do {
          const [next, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
          cursor = next;
          if (keys.length) await redis.del(...keys);
        } while (cursor !== '0');
      } else {
        for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key);
      }
    } catch (err) {
      console.error('[cache] invalidate failed:', err.message);
    }
  },

  _reset() {
    memory.clear();
    stats.hits = 0;
    stats.misses = 0;
  },
};

export const boardKey = (boardId) => `board:${boardId}:`;

// Any task, column, member or board write calls this: it clears that board's cached views
// and the admin totals (which count tasks and boards).
export async function invalidateBoard(boardId) {
  await Promise.all([cache.invalidate(boardKey(boardId)), cache.invalidate('admin:')]);
}
