import { useMemo, useState } from 'react';
import * as PO from '@radix-ui/react-popover';
import { useSearchParams } from 'react-router-dom';
import { Check, Circle, Plus, Search, Workflow, X } from 'lucide-react';
import { useBoard, useTasks } from '../../hooks/useBoards';
import { errorMessage } from '../../lib/api';
import { rankTasks } from '../../lib/commands';
import { Button } from '../ui/Button';
import { PriorityIcon } from '../board/TaskBits';
import { openBlockersOf, useSetBlockers } from './useDeps';

// "Blocked by" editor inside the task drawer: what holds this card up, what it holds up, and a picker
// to add a blocker. A loop is refused by the server with the path, shown here word for word.
export function DependencyPanel({ task, boardId, canEdit }) {
  const board = useBoard(boardId).data?.board;
  const list = useTasks(boardId).data;
  const set = useSetBlockers(boardId, task._id);
  const [, setParams] = useSearchParams();
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');

  const byId = useMemo(() => new Map((list || []).map((t) => [t._id, t])), [list]);
  const blockers = (task.blockedBy || []).map((id) => byId.get(id)).filter(Boolean);
  const blocks = (list || []).filter((t) => t.blockedBy?.includes(task._id));
  const waiting = openBlockersOf(task, list);
  const columnName = (t) => board?.columns.find((c) => c._id === t.column)?.name ?? '';
  const ref = (t) => `${board?.key ?? ''}-${t.number}`;
  const anyDeps = blockers.length > 0 || blocks.length > 0;

  const save = (ids) => {
    setError('');
    set.mutate(ids, {
      onError: (e) => {
        setError(errorMessage(e));
        setPicking(false);
      },
      onSuccess: () => setPicking(false),
    });
  };
  const open = (id) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set('task', id);
      return n;
    });

  // Candidates: unfinished tasks on this board that are not this one and not already a blocker.
  const candidates = useMemo(() => {
    const pool = (list || []).filter((t) => t._id !== task._id && !task.blockedBy?.includes(t._id) && !t.completedAt);
    if (!q.trim()) return pool.slice(0, 8).map((t) => ({ task: t }));
    return rankTasks(
      q,
      pool.map((t) => ({ task: t, board })),
      8,
    );
  }, [list, task, q, board]);

  return (
    <section className="mt-5" aria-labelledby="deps-h">
      <div className="flex items-center justify-between">
        <h3 id="deps-h" className="text-[13px] font-semibold">
          Blocked by {blockers.length > 0 && <span className="tabular ml-1 font-normal text-muted">{blockers.length}</span>}
        </h3>
        <div className="flex items-center gap-1">
          {anyDeps && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setParams((p) => {
                  const n = new URLSearchParams(p);
                  n.set('deps', 'graph');
                  return n;
                })
              }
            >
              <Workflow className="size-3.5" /> Graph
            </Button>
          )}
          {canEdit && (
            <PO.Root
              open={picking}
              onOpenChange={(o) => {
                setPicking(o);
                setQ('');
              }}
            >
              <PO.Trigger asChild>
                <Button size="sm" variant="ghost">
                  <Plus className="size-3.5" /> Add blocker
                </Button>
              </PO.Trigger>
              <PO.Portal>
                <PO.Content
                  align="end"
                  sideOffset={4}
                  className="rr-pop z-[60] w-[min(340px,calc(100vw-24px))] rounded-xl border border-line bg-sheet p-1.5 shadow-[var(--shadow-pop)]"
                >
                  <label className="flex h-9 items-center gap-2 border-b border-line px-2 text-muted">
                    <Search className="size-4" aria-hidden />
                    <span className="sr-only">Find a task that blocks this one</span>
                    <input
                      autoFocus
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Find a task"
                      maxLength={80}
                      className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-muted"
                    />
                  </label>
                  <ul className="mt-1 max-h-60 overflow-y-auto">
                    {candidates.length === 0 && (
                      <li className="px-3 py-4 text-center text-[13px] text-muted">{list?.length ? 'No open task matches.' : 'No other tasks yet.'}</li>
                    )}
                    {candidates.map(({ task: t }) => (
                      <li key={t._id}>
                        <button
                          type="button"
                          disabled={set.isPending}
                          onClick={() => save([...(task.blockedBy || []), t._id])}
                          className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-[14px] hover:bg-panel focus-visible:bg-panel focus-visible:outline-none"
                        >
                          <PriorityIcon priority={t.priority} />
                          <span className="tabular w-[58px] shrink-0 text-[12px] text-muted">{ref(t)}</span>
                          <span className="min-w-0 flex-1 truncate">{t.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </PO.Content>
              </PO.Portal>
            </PO.Root>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-bad-bg px-3 py-2 text-[13px] text-bad">
          {error}
        </p>
      )}
      {waiting.length > 0 && (
        <p className="mt-2 rounded-lg bg-warn-bg px-3 py-2 text-[13px] text-warn">
          Waiting on {waiting.map(ref).join(', ')}. Finish {waiting.length > 1 ? 'those' : 'it'} first.
        </p>
      )}

      {blockers.length === 0 ? (
        <p className="mt-2 px-1 text-[13px] text-muted">
          {canEdit ? 'Nothing holds this up. Add a blocker if another task must finish first.' : 'Nothing holds this up.'}
        </p>
      ) : (
        <ul className="mt-1.5">
          {blockers.map((b) => (
            <li key={b._id} className="group flex min-h-10 items-center gap-2 rounded-lg px-1 hover:bg-panel">
              {b.completedAt ? (
                <Check className="size-4 shrink-0 text-good" aria-label="Done" />
              ) : (
                <Circle className="size-4 shrink-0 text-warn" aria-label="Not done" />
              )}
              <button type="button" onClick={() => open(b._id)} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-[14px]">
                <span className="tabular w-[58px] shrink-0 text-[12px] text-muted">{ref(b)}</span>
                <span className={b.completedAt ? 'truncate text-muted line-through' : 'truncate'}>{b.title}</span>
                <span className="ml-auto hidden shrink-0 text-[12px] text-muted sm:inline">{columnName(b)}</span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => save(task.blockedBy.filter((id) => id !== b._id))}
                  disabled={set.isPending}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel-2 hover:text-ink"
                  aria-label={`Remove blocker ${ref(b)}`}
                >
                  <X className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {blocks.length > 0 && (
        <div className="mt-3">
          <h4 className="px-1 text-[12px] font-medium text-muted">Holding up</h4>
          <ul className="mt-1">
            {blocks.map((b) => (
              <li key={b._id}>
                <button
                  type="button"
                  onClick={() => open(b._id)}
                  className="flex min-h-9 w-full items-center gap-2 rounded-lg px-1 text-left text-[14px] hover:bg-panel"
                >
                  <span className="tabular w-[58px] shrink-0 text-[12px] text-muted">{ref(b)}</span>
                  <span className="truncate">{b.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
