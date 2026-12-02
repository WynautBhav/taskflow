import Redis from 'ioredis';
import { env } from './env.js';

// One shared Redis client, or null when REDIS_URL is not set (memory fallbacks are used then).
export const redis = env.redisUrl
  ? new Redis(env.redisUrl, { maxRetriesPerRequest: 2, enableOfflineQueue: false, lazyConnect: false })
  : null;

if (redis) {
  redis.on('error', (err) => console.error('[redis]', err.message));
  redis.on('ready', () => console.log('[redis] connected'));
}
