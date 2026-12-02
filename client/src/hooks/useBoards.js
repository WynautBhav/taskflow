import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '../lib/api';

export const keys = {
  boards: ['boards'],
  board: (id) => ['board', id],
  tasks: (id) => ['board', id, 'tasks'],
  task: (id, taskId) => ['board', id, 'task', taskId],
  dashboard: (id) => ['board', id, 'dashboard'],
  activity: (id) => ['board', id, 'activity'],
  myTasks: ['me', 'tasks'],
  notifications: ['notifications'],
};

export const useBoards = () => useQuery({ queryKey: keys.boards, queryFn: () => api.get('/boards').then((r) => r.data.boards) });

export const useBoard = (id) =>
  useQuery({ queryKey: keys.board(id), queryFn: () => api.get(`/boards/${id}`).then((r) => r.data), enabled: !!id });

// Tasks deleted with Undo still pending: hidden from every refetch until the server delete runs.
const pendingDeletes = new Map(); // taskId -> url
const hidePending = (list) => (pendingDeletes.size ? list.filter((t) => !pendingDeletes.has(t._id)) : list);

// If the tab closes during the undo window, send the delete anyway so "deleted" stays true.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    pendingDeletes.forEach((url) => fetch(url, { method: 'DELETE', credentials: 'include', keepalive: true }).catch(() => {}));
    pendingDeletes.clear();
  });
}

export const useTasks = (id) =>
  useQuery({ queryKey: keys.tasks(id), queryFn: () => api.get(`/boards/${id}/tasks`, { params: { limit: 200 } }).then((r) => r.data.tasks), enabled: !!id, select: hidePending });

export const useTask = (id, taskId) =>
  useQuery({ queryKey: keys.task(id, taskId), queryFn: () => api.get(`/boards/${id}/tasks/${taskId}`).then((r) => r.data), enabled: !!id && !!taskId });

export function useDashboard(id) {
  return useQuery({
    queryKey: keys.dashboard(id),
    queryFn: () => api.get(`/boards/${id}/dashboard`).then((r) => ({ ...r.data, xCache: r.headers['x-cache'] })),
    enabled: !!id,
  });
}

export const useActivity = (id) =>
  useQuery({ queryKey: keys.activity(id), queryFn: () => api.get(`/boards/${id}/activity`, { params: { limit: 30 } }).then((r) => r.data.activity), enabled: !!id });

export const useMyTasks = () => useQuery({ queryKey: keys.myTasks, queryFn: () => api.get('/me/tasks').then((r) => r.data.tasks) });

export const useNotifications = () =>
  useQuery({ queryKey: keys.notifications, queryFn: () => api.get('/notifications', { params: { limit: 30 } }).then((r) => r.data), refetchInterval: 60_000 });

// Puts a task into the board's cached list (insert or replace). Used by mutations and live events.
export function upsertTask(qc, boardId, task) {
  qc.setQueryData(keys.tasks(boardId), (list) => {
    if (!list) return list;
    if (pendingDeletes.has(task._id)) return list;
    const i = list.findIndex((t) => t._id === task._id);
    if (i === -1) return [...list, task];
    const next = list.slice();
    next[i] = task;
    return next;
  });
}

export function removeTask(qc, boardId, taskId) {
  qc.setQueryData(keys.tasks(boardId), (list) => list?.filter((t) => t._id !== taskId));
}

// Anything that changes tasks also changes the dashboard, the activity feed and my-tasks.
export function invalidateDerived(qc, boardId) {
  qc.invalidateQueries({ queryKey: keys.dashboard(boardId) });
  qc.invalidateQueries({ queryKey: keys.activity(boardId) });
  qc.invalidateQueries({ queryKey: keys.myTasks });
  qc.invalidateQueries({ queryKey: keys.boards });
}

export function useTaskActions(boardId) {
  const qc = useQueryClient();
  const base = `/boards/${boardId}/tasks`;
  const onError = (e) => toast.error(errorMessage(e));

  const create = useMutation({
    mutationFn: (body) => api.post(base, body).then((r) => r.data.task),
    onSuccess: (task) => {
      upsertTask(qc, boardId, task);
      invalidateDerived(qc, boardId);
    },
    onError,
  });

  const update = useMutation({
    mutationFn: ({ id, ...body }) => api.patch(`${base}/${id}`, body).then((r) => r.data.task),
    onSuccess: (task) => {
      upsertTask(qc, boardId, task);
      qc.invalidateQueries({ queryKey: keys.task(boardId, task._id) });
      invalidateDerived(qc, boardId);
    },
    onError,
  });

  // Moves are applied to the cache first so the card never jumps back while the request is in flight.
  const move = useMutation({
    mutationFn: ({ id, column, order }) => api.post(`${base}/${id}/move`, { column, order }).then((r) => r.data.task),
    // The caller may already have applied the move (so the card never flickers) and passes the snapshot to roll back to.
    onMutate: ({ id, column, order, prev }) => {
      qc.cancelQueries({ queryKey: keys.tasks(boardId) });
      const snapshot = prev ?? qc.getQueryData(keys.tasks(boardId));
      qc.setQueryData(keys.tasks(boardId), (list) => list?.map((t) => (t._id === id ? { ...t, column, order } : t)));
      return { prev: snapshot };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.tasks(boardId), ctx.prev);
      onError(e);
    },
    onSuccess: (task) => {
      upsertTask(qc, boardId, task);
      invalidateDerived(qc, boardId);
    },
  });

  const remove = useMutation({
    mutationFn: (id) => api.delete(`${base}/${id}`).then(() => id),
    onSuccess: (id) => {
      removeTask(qc, boardId, id);
      invalidateDerived(qc, boardId);
    },
    onError,
  });

  // Hides the task at once and deletes it on the server after five seconds unless Undo is pressed.
  const removeWithUndo = (task, label) => {
    const snapshot = qc.getQueryData(keys.tasks(boardId));
    removeTask(qc, boardId, task._id);
    let undone = false;
    pendingDeletes.set(task._id, `${api.defaults.baseURL}${base}/${task._id}`);
    const timer = setTimeout(() => {
      if (undone || !pendingDeletes.has(task._id)) return;
      pendingDeletes.delete(task._id);
      remove.mutate(task._id);
    }, 5000);
    toast(`${label} deleted`, {
      duration: 5000,
      action: {
        label: 'Undo',
        onClick: () => {
          undone = true;
          clearTimeout(timer);
          pendingDeletes.delete(task._id);
          qc.setQueryData(keys.tasks(boardId), (list) => (list?.some((t) => t._id === task._id) ? list : [...(list || []), snapshot?.find((t) => t._id === task._id) || task]));
          toast.success(`${label} restored`);
        },
      },
    });
  };

  return { create, update, move, remove, removeWithUndo };
}

// A generic board mutation (settings, members, columns) that refreshes the board afterwards.
export function useBoardMutation(boardId, fn, { success, onSuccess } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      qc.invalidateQueries({ queryKey: keys.board(boardId) });
      qc.invalidateQueries({ queryKey: keys.boards });
      if (success) toast.success(typeof success === 'function' ? success(data, vars) : success);
      onSuccess?.(data, vars);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}
