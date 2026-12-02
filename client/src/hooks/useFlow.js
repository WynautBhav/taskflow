import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import { registerLedgerSource } from '../lib/replay';

// Everything the flow views read. All keys live under ['board', id, 'flow', ...] so one call clears them.
export const flowKeys = {
  all: (id) => ['board', id, 'flow'],
  transitions: (id) => ['board', id, 'flow', 'transitions'],
  cfd: (id, days) => ['board', id, 'flow', 'cfd', days],
  cycle: (id) => ['board', id, 'flow', 'cycle'],
  aging: (id) => ['board', id, 'flow', 'aging'],
  forecast: (id, ask) => ['board', id, 'flow', 'forecast', ask],
};

export const invalidateFlow = (qc, boardId) => qc.invalidateQueries({ queryKey: flowKeys.all(boardId) });

// GET and keep the cache header, which the page shows as proof the server answered from its cache.
const read = (url, params) => api.get(url, { params }).then((r) => ({ ...r.data, xCache: r.headers['x-cache'] }));

export const useCfd = (boardId, days = 30) =>
  useQuery({ queryKey: flowKeys.cfd(boardId, days), queryFn: () => read(`/flow/${boardId}/cfd`, { days }), enabled: !!boardId, placeholderData: (prev) => prev });

export const useCycleTime = (boardId) =>
  useQuery({ queryKey: flowKeys.cycle(boardId), queryFn: () => read(`/flow/${boardId}/cycle-time`), enabled: !!boardId });

// Used by every card's aging dot: one request per board, shared, quiet when it fails.
export const useAging = (boardId) =>
  useQuery({ queryKey: flowKeys.aging(boardId), queryFn: () => read(`/flow/${boardId}/aging`), enabled: !!boardId, staleTime: 60_000, retry: false });

// Not enough history is a normal answer, not a failure: it comes back as { locked: true, have, need, days, needDays }.
export const useForecast = (boardId, ask, enabled = true) =>
  useQuery({
    queryKey: flowKeys.forecast(boardId, ask),
    enabled: !!boardId && enabled,
    queryFn: () =>
      read(`/flow/${boardId}/forecast`, ask).catch((err) => {
        if (err?.response?.status === 422) return { locked: true, ...err.response.data };
        throw err;
      }),
    placeholderData: (prev) => prev,
  });

const fetchLedger = (boardId) => api.get(`/flow/${boardId}/transitions`).then((r) => r.data.transitions);
export const useTransitions = (boardId, enabled = true) =>
  useQuery({ queryKey: flowKeys.transitions(boardId), queryFn: () => fetchLedger(boardId), enabled: !!boardId && enabled, staleTime: 15_000 });

// lib/replay.js reads the ledger from the query cache and asks for it to be warmed, without importing React Query itself.
registerLedgerSource({
  rows: (boardId) => (boardId ? queryClient.getQueryData(flowKeys.transitions(boardId)) ?? null : null),
  warm: (boardId) => {
    if (boardId) queryClient.prefetchQuery({ queryKey: flowKeys.transitions(boardId), queryFn: () => fetchLedger(boardId), staleTime: 15_000 });
  },
});

// Re-reads the flow figures when the board's tasks change shape (a card moved, made or removed), so an
// open Flow page follows live moves from teammates. `signature` changes exactly when that happens; null
// means the tasks have not loaded yet, and the first real value is the baseline, not a change.
export function useRefreshOnChange(boardId, signature) {
  const qc = useQueryClient();
  const seen = useRef(null);
  useEffect(() => {
    if (signature == null) return;
    if (seen.current != null && seen.current !== signature) invalidateFlow(qc, boardId);
    seen.current = signature;
  }, [qc, boardId, signature]);
}
