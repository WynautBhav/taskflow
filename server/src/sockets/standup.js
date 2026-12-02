// Live standup sessions: one per board, held in memory. The state functions are pure (they take
// the map and the clock) so they can be tested without sockets.

const ID = /^[a-f\d]{24}$/i;
const isId = (v) => typeof v === 'string' && ID.test(v);
export const MAX_ORDER = 50;
export const MIN_TURN = 15;
export const MAX_TURN = 300;
export const DEFAULT_TURN = 60;
export const MAX_NOTE = 1000;

const fail = (error) => ({ ok: false, error });

// Starts a session. `memberIds` are the board's members; everyone in `order` must be one.
export function startSession(sessions, { boardId, presenterId, order, turnSeconds, memberIds, now = Date.now() }) {
  if (!isId(boardId) || !isId(presenterId)) return fail('invalid');
  if (!Array.isArray(order) || order.length < 1 || order.length > MAX_ORDER || !order.every(isId)) return fail('invalid');
  const ids = [...new Set(order.map((id) => id.toLowerCase()))];
  const members = new Set((memberIds || []).map((id) => String(id).toLowerCase()));
  if (!ids.every((id) => members.has(id))) return fail('not-members');
  const turn = turnSeconds === undefined ? DEFAULT_TURN : turnSeconds;
  if (!Number.isInteger(turn) || turn < MIN_TURN || turn > MAX_TURN) return fail('invalid');
  if (sessions.has(boardId)) return fail('active');
  const session = { presenterId, order: ids, index: 0, startedAt: now, turnStartedAt: now, turnSeconds: turn, notes: {} };
  sessions.set(boardId, session);
  return { ok: true, session };
}

// Moves the turn by `delta`, clamped to the order. Only the presenter may.
export function moveSession(sessions, { boardId, userId, delta, now = Date.now() }) {
  const s = sessions.get(boardId);
  if (!s) return fail('none');
  if (s.presenterId !== userId) return fail('forbidden');
  s.index = Math.min(s.order.length - 1, Math.max(0, s.index + delta));
  s.turnStartedAt = now;
  return { ok: true, session: s };
}

// Ends a session. Pass userId to require the presenter; omit it for a server-side end.
export function endSession(sessions, { boardId, userId }) {
  const s = sessions.get(boardId);
  if (!s) return fail('none');
  if (userId !== undefined && s.presenterId !== userId) return fail('forbidden');
  sessions.delete(boardId);
  return { ok: true };
}

// What the speaker said on their turn (a live transcript). Only the person whose turn it is may write their own note.
export function sayInSession(sessions, { boardId, userId, text }) {
  const s = sessions.get(boardId);
  if (!s) return fail('none');
  if (typeof text !== 'string' || text.length > MAX_NOTE * 2) return fail('invalid');
  const uid = String(userId).toLowerCase();
  if (s.order[s.index] !== uid) return fail('forbidden');
  const clean = [...text].map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE);
  s.notes = { ...s.notes, [uid]: clean };
  return { ok: true, session: s };
}

export const getSession = (sessions, boardId) => sessions.get(boardId) || null;

// What clients receive: a copy of the session plus the server clock, for drift-free timers.
export const present = (session, now = Date.now()) => (session ? { ...session, order: [...session.order], notes: { ...(session.notes || {}) }, now } : null);

// Wires the standup events onto one socket. `lookup(boardId, userId)` resolves to
// { role, memberIds } from the database (or null), exactly as board:join resolves membership.
export function registerStandup({ io, socket, sessions, boardRoom, lookup }) {
  const { userId } = socket.data;
  const inRoom = (boardId) => isId(boardId) && socket.rooms.has(boardRoom(boardId));
  const reply = (ack, res) => typeof ack === 'function' && ack(res);

  socket.on('standup:start', async (msg, ack) => {
    try {
      const { boardId, order, turnSeconds } = msg || {};
      if (!inRoom(boardId)) return reply(ack, fail('invalid'));
      const found = await lookup(boardId, userId);
      if (!found || !['owner', 'editor'].includes(found.role)) return reply(ack, fail('forbidden'));
      const res = startSession(sessions, { boardId, presenterId: userId, order, turnSeconds, memberIds: found.memberIds });
      if (res.ok) io.to(boardRoom(boardId)).emit('standup:state', present(res.session));
      reply(ack, res.ok ? { ok: true } : res);
    } catch {
      reply(ack, fail('error'));
    }
  });

  for (const [event, delta] of [['standup:next', 1], ['standup:prev', -1]]) {
    socket.on(event, (msg, ack) => {
      const { boardId } = msg || {};
      if (!inRoom(boardId)) return reply(ack, fail('invalid'));
      const res = moveSession(sessions, { boardId, userId, delta });
      if (res.ok) io.to(boardRoom(boardId)).emit('standup:state', present(res.session));
      reply(ack, res.ok ? { ok: true } : res);
    });
  }

  socket.on('standup:end', (msg, ack) => {
    const { boardId } = msg || {};
    if (!inRoom(boardId)) return reply(ack, fail('invalid'));
    const res = endSession(sessions, { boardId, userId });
    if (res.ok) io.to(boardRoom(boardId)).emit('standup:state', null);
    reply(ack, res);
  });

  socket.on('standup:say', (msg, ack) => {
    const { boardId, text } = msg || {};
    if (!inRoom(boardId)) return reply(ack, fail('invalid'));
    const res = sayInSession(sessions, { boardId, userId, text });
    if (res.ok) io.to(boardRoom(boardId)).emit('standup:state', present(res.session));
    reply(ack, res.ok ? { ok: true } : res);
  });

  socket.on('standup:get', (msg, ack) => {
    const { boardId } = msg || {};
    if (!inRoom(boardId)) return reply(ack, fail('invalid'));
    reply(ack, { ok: true, state: present(getSession(sessions, boardId)) });
  });
}

// Ends the room's session when its presenter has no other socket left in the room.
// `excludeId` is the socket that is going away (it may still be listed while disconnecting).
export async function endIfPresenterGone({ io, sessions, boardRoom, boardId, excludeId }) {
  const s = sessions.get(boardId);
  if (!s) return;
  const peers = await io.in(boardRoom(boardId)).fetchSockets();
  if (peers.some((p) => p.id !== excludeId && p.data.userId === s.presenterId)) return;
  if (endSession(sessions, { boardId }).ok) io.to(boardRoom(boardId)).emit('standup:state', null);
}
