import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { invalidateDerived, keys, upsertTask } from '../../hooks/useBoards';

const done = (t) => Boolean(t?.completedAt);

// The tasks that still hold `task` up: its blockers that are not finished, from the board's cached list.
export function openBlockersOf(task, list) {
  if (!task?.blockedBy?.length || !list) return [];
  const byId = new Map(list.map((t) => [t._id, t]));
  return task.blockedBy.map((id) => byId.get(id)).filter((b) => b && !done(b));
}

// Cards read the board's cached task list and never fetch it themselves (`enabled: false`), so a board of
// many cards does not start many requests.
export function useOpenBlockers(task) {
  return useQuery({
    queryKey: keys.tasks(task.board),
    queryFn: () => api.get(`/boards/${task.board}/tasks`, { params: { limit: 200 } }).then((r) => r.data.tasks),
    enabled: false,
    select: (list) => openBlockersOf(task, list).map((b) => ({ _id: b._id, number: b.number, title: b.title })),
  });
}

export function useSetBlockers(boardId, taskId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (blockedBy) => api.put(`/deps/${boardId}/tasks/${taskId}`, { blockedBy }).then((r) => r.data.task),
    onSuccess: (task) => {
      upsertTask(qc, boardId, task);
      qc.invalidateQueries({ queryKey: keys.task(boardId, taskId) });
      qc.invalidateQueries({ queryKey: ['deps', boardId] });
      invalidateDerived(qc, boardId);
    },
  });
}
