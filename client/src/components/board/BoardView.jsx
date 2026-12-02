import { useEffect, useMemo, useRef, useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import clsx from 'clsx';
import { useBoardCtx } from './BoardLayout';
import { CardFace, SortableCard } from './TaskCard';
import { Cursors } from './Cursors';
import { columnColor } from './FlowStrip';
import { keys, useTaskActions } from '../../hooks/useBoards';
import { useCursorBroadcast } from '../../hooks/useLiveSocket';
import { useLive } from '../../stores/liveStore';
import { useAuth } from '../../stores/authStore';
import { ErrorState, Skeleton } from '../ui/States';
import { Avatar } from '../ui/Avatar';
import { Kbd } from '../ui/Kbd';
import { firstName } from '../../lib/format';
import { errorMessage } from '../../lib/api';

const byOrder = (a, b) => a.order - b.order || a.number - b.number;

// A new order value between the neighbours, so only the moved card is written.
function orderBetween(prev, next) {
  if (prev == null && next == null) return 1024;
  if (prev == null) return next - 1024;
  if (next == null) return prev + 1024;
  return (prev + next) / 2;
}

function celebrate(taskId) {
  const el = document.querySelector(`[data-task-id="${taskId}"]`);
  const r = el?.getBoundingClientRect();
  const origin = r ? { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight } : { x: 0.8, y: 0.4 };
  // canvas-confetti wants hex, so read the theme's own token values instead of hard-coding a palette.
  const css = getComputedStyle(document.documentElement);
  const colors = ['--flame', '--ink', '--good', '--warn'].map((v) => css.getPropertyValue(v).trim()).filter((c) => c.startsWith('#'));
  confetti({ particleCount: 70, spread: 65, startVelocity: 34, scalar: 0.85, ticks: 140, origin, colors: colors.length ? colors : undefined, disableForReducedMotion: true });
}

function Column({ column, columns, tasks, canEdit, onAdd, replaying, firstRun, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: column._id });
  // Replay estimates the stages before Done, so it does not judge them against the limit.
  const limit = replaying ? 0 : column.wipLimit || 0;
  const over = limit > 0 && tasks.length > limit;
  const full = limit > 0 && tasks.length === limit;
  return (
    <section
      id={`lane-${column._id}`}
      aria-label={`${column.name}, ${tasks.length} tasks${limit ? `, limit ${limit}${over ? ', over the limit' : ''}` : ''}`}
      className="flex min-h-[440px] w-[86vw] shrink-0 snap-start flex-col rounded-xl bg-surface-1 shadow-[0_0_0_1px_var(--line-1)] sm:w-[296px]"
    >
      <header className="flex h-10 items-center gap-2 px-3">
        <span className="size-2 rounded-full" style={{ background: columnColor(columns, column) }} aria-hidden />
        <h2 className="text-sm font-medium">{column.name}</h2>
        {limit > 0 ? (
          <span
            className={clsx('inline-flex h-5 items-center rounded-xs px-1.5 font-mono text-2xs font-medium tabular transition-colors', over ? 'bg-bad text-flame-ink' : full ? 'bg-warn-soft text-warn' : 'text-ink-3')}
            title={`Work limit: ${limit} at a time`}
          >
            {tasks.length}/{limit}{over ? ' over' : full ? ' full' : ''}
          </span>
        ) : (
          <span className="font-mono text-xs text-ink-3 tabular">{tasks.length}</span>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => onAdd(column._id)}
            className="ml-auto inline-flex size-7 items-center justify-center rounded-md text-ink-3 transition-colors [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink pointer-coarse:size-11"
            aria-label={`Add a task to ${column.name}`}
          >
            <Plus className="size-4" />
          </button>
        )}
      </header>
      <SortableContext items={tasks.map((t) => t._id)} strategy={verticalListSortingStrategy}>
        <ul
          ref={setNodeRef}
          className={clsx(
            'flex min-h-[148px] flex-1 flex-col gap-2 rounded-b-xl px-2 pt-0.5 pb-2 transition-[box-shadow,background-color] duration-150',
            isOver && 'bg-flame-soft shadow-[inset_0_0_0_1px_var(--flame-line)]',
            over && !isOver && 'bg-bad-soft',
          )}
        >
          {children}
          {tasks.length === 0 && (
            <li className={clsx('flex', firstRun && 'flex-1')}>
              {canEdit && !column.isDone ? (
                <button
                  type="button"
                  onClick={() => onAdd(column._id)}
                  className={clsx(
                    'flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-6 text-center text-sm transition-colors duration-150', firstRun && 'flex-1',
                    firstRun ? 'border-flame-line text-ink-2 [@media(hover:hover)]:hover:bg-flame-soft' : 'border-line-3 text-ink-3 [@media(hover:hover)]:hover:border-ink-4 [@media(hover:hover)]:hover:text-ink-2',
                  )}
                >
                  <span className="font-medium">{firstRun ? 'Add your first task' : 'Add a task'}</span>
                  <span className="hidden items-center gap-1 text-xs text-ink-3 sm:inline-flex"><Kbd>mod</Kbd><Kbd>K</Kbd></span>
                </button>
              ) : (
                <span className="flex min-h-24 w-full items-center justify-center rounded-lg border border-dashed border-line-2 px-4 py-6 text-center text-xs text-ink-3">
                  {column.isDone ? 'Finished work lands here' : 'Nothing here'}
                </span>
              )}
            </li>
          )}
        </ul>
      </SortableContext>
    </section>
  );
}

// The board: columns of cards you can drag between, with everyone else's cursors drawn on top.
export default function BoardView() {
  const { board, canEdit, tasks, openTask, startQuickAdd, byId, members, replaying } = useBoardCtx();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const { move } = useTaskActions(board._id);
  const surfaceRef = useRef(null);
  const [items, setItems] = useState(null); // column -> ids while a drag is in progress
  const [activeId, setActiveId] = useState(null);
  const [justShipped, setJustShipped] = useState({});
  const startColumn = useRef(null);
  const viewing = useLive((s) => s.viewing);
  const typing = useLive((s) => s.typing);
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState([]); // focused member ids
  const searchRef = useRef(null);
  const canvasRef = useRef(null);
  const lastMove = useRef(null); // undo for the most recent move
  useCursorBroadcast(board._id, surfaceRef);

  const list = useMemo(() => tasks.data || [], [tasks.data]);
  const taskById = useMemo(() => Object.fromEntries(list.map((t) => [t._id, t])), [list]);
  const derived = useMemo(() => {
    const m = Object.fromEntries(board.columns.map((c) => [c._id, []]));
    list.slice().sort(byOrder).forEach((t) => m[t.column]?.push(t._id));
    return m;
  }, [list, board.columns]);
  const view = items || derived;
  const viewersOf = useMemo(() => {
    const out = {};
    Object.entries(viewing).forEach(([uid, v]) => {
      if (!v.taskId || uid === me._id) return;
      (out[v.taskId] ||= []).push(byId[uid] || { _id: uid, name: v.name, hue: v.hue });
    });
    return out;
  }, [viewing, byId, me._id]);

  // Focus filter: cards that do not match fade back instead of disappearing, so the board keeps its shape.
  const filtering = query.trim() !== '' || people.length > 0;
  const matches = useMemo(() => {
    if (!filtering) return null;
    const q = query.trim().toLowerCase();
    const ids = new Set();
    list.forEach((t) => {
      const text = `${board.key}-${t.number} ${t.title} ${(t.labels || []).join(' ')}`.toLowerCase();
      const okText = !q || text.includes(q.replace(/^#/, ''));
      const okPeople = !people.length || (t.assignees || []).some((a) => people.includes(a._id));
      if (okText && okPeople) ids.add(t._id);
    });
    return ids;
  }, [filtering, query, people, list, board.key]);
  const [tick, setTick] = useState(0);
  const typingOn = useMemo(() => {
    const out = {};
    Object.entries(typing).forEach(([uid, t]) => {
      if (uid !== me._id && Date.now() - t.at < 3500) out[t.taskId] = t;
    });
    return out;
  }, [typing, me._id, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Re-check every 0.7 s while someone is typing, so the label goes away when they stop.
  const anyTyping = Object.keys(typingOn).length > 0;
  useEffect(() => {
    if (!anyTyping) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 700);
    return () => clearInterval(id);
  }, [anyTyping]);

  // A new board starts with a clean slate.
  useEffect(() => {
    lastMove.current = null;
    setQuery('');
    setPeople([]);
  }, [board._id]);

  // Replay is about work reaching Done, so bring the right-hand columns into view while it plays.
  useEffect(() => {
    const el = canvasRef.current;
    if (!replaying || !el) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: el.scrollWidth, behavior: smooth ? 'smooth' : 'auto' });
  }, [replaying]);

  // Each toast undoes its own move. Refuses when a teammate has moved or deleted the card since.
  const undoMove = (m) => {
    if (!m) return;
    if (lastMove.current === m) lastMove.current = null;
    const now = qc.getQueryData(keys.tasks(board._id))?.find((t) => t._id === m.id);
    if (!now || now.column !== m.toColumn) {
      toast(`${m.ref} changed since, so it was not moved back`);
      return;
    }
    move.mutate({ id: m.id, column: m.column, order: m.order });
    useLive.getState().flash(m.id);
    toast(`${m.ref} moved back`);
  };
  const dialogOpen = () => !!document.querySelector('[role="dialog"]');

  // "/" jumps to search, Ctrl/Cmd+Z undoes the last move, Esc clears the filter.
  useEffect(() => {
    const onKey = (e) => {
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === '/' && !inField) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !inField && !replaying && !dialogOpen() && lastMove.current) {
        e.preventDefault();
        undoMove(lastMove.current);
      } else if (e.key === 'Escape' && !dialogOpen() && (inField ? e.target === searchRef.current : true) && (query || people.length)) {
        setQuery('');
        setPeople([]);
        searchRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const findColumn = (id, map = view) => (id in map ? id : Object.keys(map).find((c) => map[c].includes(id)));

  const onDragStart = ({ active }) => {
    setActiveId(active.id);
    startColumn.current = findColumn(active.id, derived);
    setItems(Object.fromEntries(Object.entries(derived).map(([k, v]) => [k, v.slice()])));
  };

  const onDragOver = ({ active, over }) => {
    if (!over) return;
    setItems((prev) => {
      const from = findColumn(active.id, prev);
      const to = findColumn(over.id, prev);
      if (!from || !to || from === to) return prev;
      const target = prev[to].slice();
      const overIndex = target.indexOf(over.id);
      target.splice(overIndex >= 0 ? overIndex : target.length, 0, active.id);
      return { ...prev, [from]: prev[from].filter((x) => x !== active.id), [to]: target };
    });
  };

  const onDragEnd = ({ active, over }) => {
    const current = items;
    setActiveId(null);
    if (!current || !over) {
      setItems(null);
      return;
    }
    const col = findColumn(active.id, current);
    let ids = current[col];
    const overIndex = ids.indexOf(over.id);
    const fromIndex = ids.indexOf(active.id);
    if (overIndex >= 0 && overIndex !== fromIndex) ids = arrayMove(ids, fromIndex, overIndex);
    const at = ids.indexOf(active.id);
    const order = orderBetween(taskById[ids[at - 1]]?.order, taskById[ids[at + 1]]?.order);
    const task = taskById[active.id];
    setItems(null);
    if (task.column === col && Math.abs(task.order - order) < 1e-9) return;

    // Apply the move to the cache in the same frame the drag ends, then tell the server.
    const prev = qc.getQueryData(keys.tasks(board._id));
    const toDone = board.columns.find((c) => c._id === col)?.isDone;
    const fromDone = board.columns.find((c) => c._id === startColumn.current)?.isDone;
    qc.setQueryData(keys.tasks(board._id), (l) => l?.map((t) => (t._id === task._id ? { ...t, column: col, order, completedAt: toDone ? t.completedAt || new Date().toISOString() : null } : t)));
    move.mutate({ id: task._id, column: col, order, prev });
    const ref = `${board.key}-${task.number}`;
    const target = board.columns.find((c) => c._id === col);
    const thisMove = { id: task._id, column: task.column, order: task.order, toColumn: col, ref };
    lastMove.current = thisMove;
    if (toDone && !fromDone) {
      setJustShipped((s) => ({ ...s, [task._id]: Date.now() }));
      requestAnimationFrame(() => celebrate(task._id));
    }
    if (task.column !== col) {
      const count = ids.length;
      const overLimit = target.wipLimit > 0 && count > target.wipLimit;
      toast(toDone && !fromDone ? `${ref} shipped` : `${ref} moved to ${target.name}`, {
        description: overLimit ? `${target.name} is over its limit: ${count} of ${target.wipLimit}` : undefined,
        action: { label: 'Undo', onClick: () => undoMove(thisMove) },
      });
    }
  };

  if (tasks.isLoading) {
    return (
      <div className="tf-canvas flex flex-1 gap-3 overflow-hidden px-4 py-5 sm:px-6" role="status" aria-label="Loading tasks">
        {board.columns.map((c, i) => (
          <div key={c._id} className="w-[86vw] shrink-0 rounded-xl bg-surface-1 p-2 shadow-[0_0_0_1px_var(--line-1)] sm:w-[296px]" aria-hidden>
            <Skeleton className="mb-3 h-4 w-24" />
            {Array.from({ length: 3 - (i % 2) }, (_, k) => <Skeleton key={k} className="mb-2 h-[84px] rounded-lg" />)}
          </div>
        ))}
      </div>
    );
  }
  if (tasks.error) return <div className="p-6"><ErrorState message={errorMessage(tasks.error)} onRetry={tasks.refetch} /></div>;

  const active = activeId && taskById[activeId];
  const matchCount = matches ? matches.size : list.length;
  const togglePerson = (id) => setPeople((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6">
        <label className="relative flex h-9 w-full items-center sm:w-64">
          <span className="sr-only">Search tasks on this board</span>
          <Search className="pointer-events-none absolute left-2.5 size-4 text-ink-3" aria-hidden />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks or #label"
            className="h-9 w-full rounded-md bg-surface-3 pr-8 pl-8 text-sm text-ink shadow-[0_0_0_1px_var(--line-2)] transition-shadow duration-150 outline-none focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] max-sm:text-[16px]"
          />
          <Kbd className="pointer-events-none absolute right-2 hidden sm:inline-flex">/</Kbd>
        </label>
        <div className="flex items-center gap-1" role="group" aria-label="Focus on people">
          {members.map((m) => {
            const on = people.includes(m._id);
            return (
              <button
                key={m._id}
                type="button"
                onClick={() => togglePerson(m._id)}
                aria-pressed={on}
                title={`Focus on ${m.name}`}
                className={clsx('rounded-full p-0.5 transition-[opacity,box-shadow] duration-150 pointer-coarse:p-2', on ? 'opacity-100' : people.length ? 'opacity-40 [@media(hover:hover)]:hover:opacity-80' : 'opacity-100')}
                style={on ? { boxShadow: `0 0 0 2px oklch(var(--cursor-l) var(--cursor-c) ${m.hue ?? 200})` } : undefined}
              >
                <Avatar user={m} size={28} />
                <span className="sr-only">{m.name}</span>
              </button>
            );
          })}
        </div>
        {filtering && (
          <p className="flex items-center gap-2 text-xs text-ink-3" aria-live="polite">
            <span>
              <span className="font-mono font-medium text-ink tabular">{matchCount}</span> of {list.length} match
              {people.length === 1 && ` · ${firstName(byId[people[0]]?.name)}'s work`}
            </span>
            <button type="button" onClick={() => { setQuery(''); setPeople([]); }} className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium text-ink [@media(hover:hover)]:hover:bg-hover-2 pointer-coarse:h-11">
              <X className="size-3.5" /> Clear
            </button>
          </p>
        )}
      </div>
      <nav aria-label="Jump to a column" className="flex gap-1.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:hidden">
        {board.columns.map((c) => (
          <button
            key={c._id}
            type="button"
            onClick={() => document.getElementById(`lane-${c._id}`)?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'smooth' })}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-surface-3 px-3.5 text-sm text-ink-2 shadow-card"
          >
            <span className="size-1.5 rounded-full" style={{ background: columnColor(board.columns, c) }} aria-hidden />
            {c.name} <span className="font-mono text-xs text-ink-3 tabular">{view[c._id]?.length ?? 0}</span>
          </button>
        ))}
      </nav>
    <div ref={canvasRef} className="tf-canvas min-h-0 flex-1 snap-x scroll-pl-4 overflow-x-auto max-sm:snap-mandatory sm:scroll-pl-6">
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setItems(null); setActiveId(null); }}>
        <div ref={surfaceRef} className="relative flex min-w-max items-stretch gap-3 px-4 pt-2 pb-6 sm:px-6">
          {board.columns.map((c) => {
            const colTasks = view[c._id].map((id) => taskById[id]).filter(Boolean);
            return (
              <Column key={c._id} column={c} columns={board.columns} tasks={colTasks} canEdit={canEdit} onAdd={startQuickAdd} replaying={replaying} firstRun={list.length === 0 && c._id === board.columns.find((x) => !x.isDone)?._id}>
                {colTasks.map((t) => (
                  <SortableCard
                    key={t._id}
                    task={t}
                    boardKey={board.key}
                    canEdit={canEdit}
                    onOpen={openTask}
                    surfaceRef={surfaceRef}
                    isDone={c.isDone}
                    viewers={viewersOf[t._id] || []}
                    typingBy={typingOn[t._id]}
                    dimmed={matches ? !matches.has(t._id) : false}
                    arriving={replaying}
                    justShipped={justShipped[t._id] && Date.now() - justShipped[t._id] < 1500}
                  />
                ))}
              </Column>
            );
          })}
          <Cursors />
        </div>
        <DragOverlay dropAnimation={{ duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }}>
          {active ? <CardFace task={active} boardKey={board.key} dragging className="w-[280px] rotate-[1.5deg] scale-[1.02] cursor-grabbing" /> : null}
        </DragOverlay>
      </DndContext>
    </div>
    </div>
  );
}
