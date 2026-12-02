import { create } from 'zustand';

// Live, high-frequency board state from the socket: who is here, where their cursor is,
// which task they have open, and which cards just changed (so they can flash once).
export const useLive = create((set) => ({
  connected: false,
  online: [],
  cursors: {}, // userId -> { name, hue, x, y, at }
  viewing: {}, // userId -> { name, hue, taskId }
  flashes: {}, // taskId -> timestamp
  typing: {}, // userId -> { name, hue, taskId, at }
  setConnected: (connected) => set({ connected }),
  setOnline: (online) => set({ online }),
  moveCursor: (c) => set((s) => ({ cursors: { ...s.cursors, [c.userId]: { ...c, at: Date.now() } } })),
  dropCursor: (userId) =>
    set((s) => {
      const cursors = { ...s.cursors };
      const viewing = { ...s.viewing };
      delete cursors[userId];
      const typing = { ...s.typing };
      delete viewing[userId];
      delete typing[userId];
      return { cursors, viewing, typing };
    }),
  setTyping: (t) => set((s) => ({ typing: { ...s.typing, [t.userId]: { ...t, at: Date.now() } } })),
  setViewing: (v) => set((s) => ({ viewing: { ...s.viewing, [v.userId]: v } })),
  flash: (taskId) => set((s) => ({ flashes: { ...s.flashes, [taskId]: Date.now() } })),
  reset: () => set({ online: [], cursors: {}, viewing: {}, flashes: {}, typing: {} }),
}));
