import { startSession, moveSession, endSession, getSession, present, sayInSession, MAX_NOTE } from '../src/sockets/standup.js';

const id = (n) => String(n).padStart(24, 'a');
const [B, P, U2, U3, OUT] = [id(1), id(2), id(3), id(4), id(5)];
const members = [P, U2, U3];
const base = { boardId: B, presenterId: P, order: [P, U2, U3], memberIds: members };

describe('standup state', () => {
  let sessions;
  beforeEach(() => { sessions = new Map(); });

  test('start creates a session with defaults', () => {
    const r = startSession(sessions, { ...base, now: 1000 });
    expect(r.ok).toBe(true);
    expect(getSession(sessions, B)).toEqual({
      presenterId: P, order: [P, U2, U3], index: 0, startedAt: 1000, turnStartedAt: 1000, turnSeconds: 60, notes: {},
    });
  });

  test('start validates ids, members, size and turn length', () => {
    expect(startSession(sessions, { ...base, order: [OUT] }).error).toBe('not-members');
    expect(startSession(sessions, { ...base, order: [] }).ok).toBe(false);
    expect(startSession(sessions, { ...base, order: ['nope'] }).ok).toBe(false);
    expect(startSession(sessions, { ...base, boardId: 'x' }).ok).toBe(false);
    expect(startSession(sessions, { ...base, turnSeconds: 14 }).ok).toBe(false);
    expect(startSession(sessions, { ...base, turnSeconds: 301 }).ok).toBe(false);
    expect(startSession(sessions, { ...base, turnSeconds: 15.5 }).ok).toBe(false);
    const many = Array.from({ length: 51 }, (_, i) => id(100 + i));
    expect(startSession(sessions, { ...base, order: many, memberIds: many }).ok).toBe(false);
    expect(sessions.size).toBe(0);
    expect(startSession(sessions, { ...base, turnSeconds: 15 }).ok).toBe(true);
  });

  test('duplicate order entries collapse; second start is refused', () => {
    startSession(sessions, { ...base, order: [P, P, U2] });
    expect(getSession(sessions, B).order).toEqual([P, U2]);
    expect(startSession(sessions, base).error).toBe('active');
  });

  test('only the person whose turn it is can say their update', () => {
    startSession(sessions, base);
    expect(sayInSession(sessions, { boardId: B, userId: U2, text: 'hi' }).error).toBe('forbidden');
    expect(sayInSession(sessions, { boardId: B, userId: P, text: '  fixed   the\nlogin bug ' }).ok).toBe(true);
    expect(getSession(sessions, B).notes).toEqual({ [P]: 'fixed the login bug' });
    moveSession(sessions, { boardId: B, userId: P, delta: 1 });
    expect(sayInSession(sessions, { boardId: B, userId: P, text: 'again' }).error).toBe('forbidden');
    expect(sayInSession(sessions, { boardId: B, userId: U2, text: 'x'.repeat(MAX_NOTE + 50) }).session.notes[U2]).toHaveLength(MAX_NOTE);
    expect(sayInSession(sessions, { boardId: B, userId: U2, text: 42 }).error).toBe('invalid');
    expect(present(getSession(sessions, B)).notes[P]).toBe('fixed the login bug');
  });

  test('next and prev clamp and reset the turn clock', () => {
    startSession(sessions, { ...base, now: 1 });
    moveSession(sessions, { boardId: B, userId: P, delta: -1, now: 2 });
    expect(getSession(sessions, B)).toMatchObject({ index: 0, turnStartedAt: 2 });
    for (let i = 0; i < 5; i++) moveSession(sessions, { boardId: B, userId: P, delta: 1, now: 10 + i });
    expect(getSession(sessions, B)).toMatchObject({ index: 2, turnStartedAt: 14 });
    moveSession(sessions, { boardId: B, userId: P, delta: -1, now: 20 });
    expect(getSession(sessions, B).index).toBe(1);
  });

  test('only the presenter can move or end', () => {
    startSession(sessions, base);
    expect(moveSession(sessions, { boardId: B, userId: U2, delta: 1 }).error).toBe('forbidden');
    expect(endSession(sessions, { boardId: B, userId: U2 }).error).toBe('forbidden');
    expect(getSession(sessions, B).index).toBe(0);
    expect(endSession(sessions, { boardId: B, userId: P }).ok).toBe(true);
    expect(getSession(sessions, B)).toBeNull();
    expect(moveSession(sessions, { boardId: B, userId: P, delta: 1 }).error).toBe('none');
    expect(endSession(sessions, { boardId: B, userId: P }).error).toBe('none');
  });

  test('server-side end needs no user; present copies and stamps the clock', () => {
    startSession(sessions, base);
    const out = present(getSession(sessions, B), 99);
    expect(out.now).toBe(99);
    out.order.push('x');
    expect(getSession(sessions, B).order).toHaveLength(3);
    expect(endSession(sessions, { boardId: B }).ok).toBe(true);
    expect(present(null)).toBeNull();
  });
});
