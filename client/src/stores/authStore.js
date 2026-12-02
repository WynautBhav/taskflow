import { create } from 'zustand';
import { api } from '../lib/api';

// Session state. The token lives in an httpOnly cookie; this store only knows who is logged in.
export const useAuth = create((set) => ({
  user: null,
  status: 'idle', // idle | loading | ready
  async load() {
    set({ status: 'loading' });
    try {
      const { data } = await api.get('/auth/me');
      set({ user: data.user, status: 'ready' });
    } catch {
      set({ user: null, status: 'ready' });
    }
  },
  // Returns the user, or { needs2fa, challengeId } when a code was emailed: no session exists until it is verified.
  async login(values) {
    const { data } = await api.post('/auth/login', values);
    if (data.needs2fa) return { needs2fa: true, challengeId: data.challengeId };
    set({ user: data.user, status: 'ready' });
    return data.user;
  },
  async verify2fa(values) {
    const { data } = await api.post('/auth/2fa/verify', values);
    set({ user: data.user, status: 'ready' });
    return data.user;
  },
  setUser(user) {
    set({ user });
  },
  async register(values) {
    const { data } = await api.post('/auth/register', values);
    set({ user: data.user, status: 'ready' });
    return data.user;
  },
  async logout() {
    try {
      await api.post('/auth/logout');
    } finally {
      set({ user: null });
      // The offline cache holds this person's boards: it must not outlive their session.
      if (typeof caches !== 'undefined') caches.delete('tf-api').catch(() => {});
    }
  },
}));
