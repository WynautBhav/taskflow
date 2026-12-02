import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getSocket } from '../lib/socket';
import { useAuth } from '../stores/authStore';
import { useLive } from '../stores/liveStore';
import { firstName } from '../lib/format';
import { keys, upsertTask, removeTask, invalidateDerived } from './useBoards';

// Joins a board's live room and keeps the cached board in step with everyone else's changes.
export function useBoardSocket(boardId) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const live = useLive;

  useEffect(() => {
    if (!boardId || !me) return undefined;
    let socket;
    let cancelled = false;
    const mine = (p) => String(p?.actorId) === String(me._id);

    const handlers = {
      'task:created': (p) => {
        upsertTask(qc, boardId, p.task);
        invalidateDerived(qc, boardId);
        if (!mine(p)) {
          live.getState().flash(p.task._id);
          toast(`${firstName(p.task.createdBy?.name)} added “${p.task.title}”`);
        }
      },
      'task:updated': (p) => {
        upsertTask(qc, boardId, p.task);
        qc.invalidateQueries({ queryKey: keys.task(boardId, p.task._id) });
        invalidateDerived(qc, boardId);
        if (!mine(p)) live.getState().flash(p.task._id);
      },
      'task:moved': (p) => {
        upsertTask(qc, boardId, p.task);
        invalidateDerived(qc, boardId);
        if (!mine(p)) live.getState().flash(p.task._id);
      },
      'task:deleted': (p) => {
        removeTask(qc, boardId, p.taskId);
        invalidateDerived(qc, boardId);
      },
      'comment:created': (p) => qc.invalidateQueries({ queryKey: keys.task(boardId, p.taskId) }),
      'board:updated': () => {
        qc.invalidateQueries({ queryKey: keys.board(boardId) });
        qc.invalidateQueries({ queryKey: keys.boards });
      },
      activity: () => qc.invalidateQueries({ queryKey: keys.activity(boardId) }),
      presence: (p) => live.getState().setOnline(p.online || []),
      cursor: (c) => live.getState().moveCursor(c),
      'cursor:leave': (p) => live.getState().dropCursor(p.userId),
      viewing: (v) => live.getState().setViewing(v),
      typing: (t) => live.getState().setTyping(t),
    };

    const join = () => socket.emit('board:join', boardId, (res) => res?.online && live.getState().setOnline(res.online));
    const onConnect = () => {
      live.getState().setConnected(true);
      join();
    };
    const onDisconnect = () => live.getState().setConnected(false);

    getSocket().then((s) => {
      if (cancelled) return;
      socket = s;
      Object.entries(handlers).forEach(([e, h]) => s.on(e, h));
      s.on('connect', onConnect);
      s.on('disconnect', onDisconnect);
      if (s.connected) onConnect();
    });

    return () => {
      cancelled = true;
      live.getState().reset();
      if (!socket) return;
      socket.emit('board:leave', boardId);
      Object.entries(handlers).forEach(([e, h]) => socket.off(e, h));
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [boardId, me, qc, live]);
}

// Sends this person's cursor (normalised to the board canvas) at most every 40 ms.
export function useCursorBroadcast(boardId, canvasRef) {
  const last = useRef(0);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || !boardId) return undefined;
    const onMove = (e) => {
      const now = performance.now();
      if (now - last.current < 40) return;
      last.current = now;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      getSocket().then((s) => s.connected && s.volatile.emit('cursor', { boardId, x, y }));
    };
    el.addEventListener('pointermove', onMove);
    return () => el.removeEventListener('pointermove', onMove);
  }, [boardId, canvasRef]);
}

export function sendViewing(boardId, taskId) {
  getSocket().then((s) => s.connected && s.emit('viewing', { boardId, taskId }));
}

// Tells the room this person is typing a comment; at most once every 1.5 s.
let lastTyping = 0;
export function sendTyping(boardId, taskId) {
  if (Date.now() - lastTyping < 1500) return;
  lastTyping = Date.now();
  getSocket().then((s) => s.connected && s.emit('typing', { boardId, taskId }));
}

// Personal notifications: the bell rings and a toast names who did what.
export function useNotificationSocket(onRing) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const ring = useRef(onRing);
  ring.current = onRing;

  useEffect(() => {
    if (!me) return undefined;
    let socket;
    let cancelled = false;
    const onNote = ({ notification: n }) => {
      qc.setQueryData(keys.notifications, (d) => (d ? { notifications: [n, ...d.notifications].slice(0, 30), unread: d.unread + 1 } : d));
      qc.invalidateQueries({ queryKey: keys.myTasks });
      ring.current?.();
      const who = n.actor ? firstName(n.actor.name) : 'TaskFlow';
      const text = {
        assigned: `${who} assigned you “${n.task?.title}”`,
        mentioned: `${who} mentioned you on “${n.task?.title}”`,
        due_soon: `“${n.task?.title}” is due soon`,
        overdue: `“${n.task?.title}” is overdue`,
      }[n.type];
      toast(text || 'New notification');
    };
    getSocket().then((s) => {
      if (cancelled) return;
      socket = s;
      s.on('notification', onNote);
    });
    return () => {
      cancelled = true;
      socket?.off('notification', onNote);
    };
  }, [me, qc]);
}
