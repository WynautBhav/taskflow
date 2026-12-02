import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '../../lib/api';
import { getSocket } from '../../lib/socket';

const rulesKey = (boardId) => ['rules', boardId];

// The board's rules, kept fresh: a teammate editing rules, or a rule firing, refetches the list in every window.
export function useRules(boardId) {
  const qc = useQueryClient();
  useEffect(() => {
    let socket;
    let cancelled = false;
    const refresh = () => qc.invalidateQueries({ queryKey: rulesKey(boardId) });
    getSocket().then((s) => {
      if (cancelled) return;
      socket = s;
      s.on('rules:changed', refresh);
      s.on('rule:fired', refresh);
    });
    return () => {
      cancelled = true;
      socket?.off('rules:changed', refresh);
      socket?.off('rule:fired', refresh);
    };
  }, [boardId, qc]);
  return useQuery({ queryKey: rulesKey(boardId), queryFn: () => api.get(`/rules/${boardId}`).then((r) => r.data.rules), enabled: !!boardId });
}

export function useRuleActions(boardId) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: rulesKey(boardId) });
  const onError = (e) => toast.error(errorMessage(e));
  const create = useMutation({ mutationFn: (body) => api.post(`/rules/${boardId}`, body).then((r) => r.data.rule), onSuccess: done });
  const update = useMutation({ mutationFn: ({ id, ...body }) => api.patch(`/rules/${boardId}/${id}`, body).then((r) => r.data.rule), onSuccess: done, onError });
  const remove = useMutation({ mutationFn: (id) => api.delete(`/rules/${boardId}/${id}`), onSuccess: done, onError });
  return { create, update, remove };
}
