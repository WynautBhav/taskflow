import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Board } from '../models/Board.js';
import { User } from '../models/User.js';
import { registerStandup, endIfPresenterGone } from './standup.js';

let io = null;
const standups = new Map();

const boardRoom = (boardId) => `board:${boardId}`;
const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
const boardRoomsOf = (socket) => [...socket.rooms].filter((r) => r.startsWith('board:'));

async function onlineIn(room) {
  const peers = await io.in(room).fetchSockets();
  return [...new Set(peers.map((p) => p.data.userId))];
}

// Ends a board's standup if its presenter just lost their last socket in the room.
const checkPresenter = (boardId, excludeId) =>
  endIfPresenterGone({ io, sessions: standups, boardRoom, boardId, excludeId }).catch(() => {});

// Same membership lookup as board:join; never trusts a client-supplied role.
async function standupAccess(boardId, userId) {
  const board = await Board.findById(boardId).select('members');
  if (!board) return null;
  return { role: board.roleOf(userId), memberIds: board.members.map((m) => String(m.user?._id ?? m.user)) };
}

async function broadcastPresence(room) {
  io.to(room).emit('presence', { online: await onlineIn(room) });
}

// Socket.IO server. Clients authenticate with a short-lived socket token, are placed in their
// private `user:<id>` room, and may only join rooms of boards they belong to.
export function initSockets(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.clientOrigins, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const { token } = socket.handshake.auth || {};
      const payload = jwt.verify(token, env.jwtSecret);
      if (payload.typ !== 'socket') throw new Error('wrong token type');
      const user = await User.findById(payload.sub).select('name hue role');
      if (!user) throw new Error('no such user');
      socket.data.userId = String(user._id);
      socket.data.name = user.name;
      socket.data.hue = user.hue;
      socket.data.isAdmin = user.role === 'admin';
      next();
    } catch {
      next(new Error('unauthorised'));
    }
  });

  io.on('connection', (socket) => {
    const { userId, name, hue } = socket.data;
    socket.join(`user:${userId}`);

    // Leaves every board room, telling the people left behind.
    const leaveBoards = (except) => {
      for (const room of boardRoomsOf(socket)) {
        if (room === except) continue;
        socket.leave(room);
        socket.to(room).emit('cursor:leave', { userId });
        setTimeout(() => broadcastPresence(room).catch(() => {}), 50);
        checkPresenter(room.slice('board:'.length), socket.id);
      }
    };

    socket.on('board:join', async (boardId, ack) => {
      try {
        if (!isId(boardId)) return ack?.({ ok: false });
        const board = await Board.findById(boardId).select('members');
        // Platform admins may watch any board (read only); everyone else must be a member.
        if (!board || (!board.roleOf(userId) && !socket.data.isAdmin)) return ack?.({ ok: false });
        const room = boardRoom(boardId);
        leaveBoards(room);
        await socket.join(room);
        const online = await onlineIn(room);
        io.to(room).emit('presence', { online });
        ack?.({ ok: true, online });
      } catch {
        ack?.({ ok: false });
      }
    });

    socket.on('board:leave', (boardId) => {
      if (!isId(boardId)) return;
      const room = boardRoom(boardId);
      if (!socket.rooms.has(room)) return;
      socket.leave(room);
      socket.to(room).emit('cursor:leave', { userId });
      setTimeout(() => broadcastPresence(room).catch(() => {}), 50);
      checkPresenter(boardId, socket.id);
    });

    registerStandup({ io, socket, sessions: standups, boardRoom, lookup: standupAccess });

    // Relays carry no database data, so they only need the sender to be inside the room.
    socket.on('cursor', (msg) => {
      const { boardId, x, y } = msg || {};
      if (!isId(boardId) || !socket.rooms.has(boardRoom(boardId))) return;
      if (![x, y].every((n) => typeof n === 'number' && n >= 0 && n <= 1)) return;
      socket.to(boardRoom(boardId)).volatile.emit('cursor', { userId, name, hue, x, y });
    });

    socket.on('viewing', (msg) => {
      const { boardId, taskId } = msg || {};
      if (!isId(boardId) || !socket.rooms.has(boardRoom(boardId))) return;
      if (taskId !== null && !isId(taskId)) return;
      socket.to(boardRoom(boardId)).emit('viewing', { userId, name, hue, taskId });
    });

    // "Kabir is typing…" under a task's comments. Relay only, like cursors.
    socket.on('typing', (msg) => {
      const { boardId, taskId } = msg || {};
      if (!isId(boardId) || !isId(taskId) || !socket.rooms.has(boardRoom(boardId))) return;
      socket.to(boardRoom(boardId)).volatile.emit('typing', { userId, name, hue, taskId });
    });

    socket.on('disconnecting', () => {
      for (const room of boardRoomsOf(socket)) {
        socket.to(room).emit('cursor:leave', { userId });
        setTimeout(() => broadcastPresence(room).catch(() => {}), 50);
        checkPresenter(room.slice('board:'.length), socket.id);
      }
    });
  });
  return io;
}

// Broadcasts an event to everyone in a board room.
export function emitToBoard(boardId, event, payload) {
  if (!io) return;
  io.to(boardRoom(boardId)).emit(event, payload);
}

// Sends an event to one user's private room (every tab they have open).
export function emitToUser(userId, event, payload) {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, payload);
}

// Removes a user's sockets from a board room (used when they are removed from the board).
// With no userId, empties the whole room (used when the board is deleted).
export async function kickFromBoard(boardId, userId) {
  if (!io) return;
  const room = boardRoom(boardId);
  if (!userId) {
    io.in(room).socketsLeave(room);
    standups.delete(String(boardId));
    return;
  }
  for (const s of await io.in(room).fetchSockets()) {
    if (s.data.userId !== String(userId)) continue;
    s.leave(room);
  }
  await checkPresenter(String(boardId));
  await broadcastPresence(room);
}
