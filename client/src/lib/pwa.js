import { registerSW } from 'virtual:pwa-register';

// Name of the runtime cache that holds offline copies of board reads. Must match vite.config.js.
export const API_CACHE = 'tf-api';
const USER_KEY = 'tf_offline_user';

// Registers the service worker. Production builds only: in dev a worker would serve stale files.
export function registerPwa() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) registerSW({ immediate: true });
}

// The signed-in user is remembered (name, email, role: no token) so the app can open offline.
// /api/auth/me is never cached, so without this a cold start with no network would look signed out.
export function rememberUser(user) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    /* storage full or blocked: offline start simply shows the login page */
  }
}

export function recallUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

// Deletes the offline copies of board data and the remembered user. Call it on logout (and after a
// forced sign-out) so the next person on this device never sees the previous person's boards.
export async function clearApiCache() {
  try {
    localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
  if (typeof caches === 'undefined') return false;
  try {
    return await caches.delete(API_CACHE);
  } catch {
    return false;
  }
}
