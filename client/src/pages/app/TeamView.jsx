import { useMemo, useState } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { UserRound } from 'lucide-react';
import { toast } from 'sonner';
import clsx from 'clsx';
import { useBoardCtx } from '../../components/board/BoardLayout';
import { PriorityIcon } from '../../components/board/TaskBits';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States';
import { useTaskActions } from '../../hooks/useBoards';
import { errorMessage } from '../../lib/api';
import { PRIORITY, dueState, firstName } from '../../lib/format';

const NONE = 'unassigned';
const TONE = { bad: 'bg-bad-soft text-bad', flame: 'bg-flame-soft text-flame-text', warn: 'bg-warn-soft text-warn', muted: 'text-ink-3' };

// The assignee list after moving a card from one lane to another: the source person is replaced by the target.
function nextAssignees(task, from, to) {
  const ids = (task.assignees || []).map((a) => a._id).filter((id) => id !== from);
  if (to !== NONE && !ids.includes(to)) ids.push(to);
  return ids;
}

function CardBody({ task, boardKey }) {
  const due = dueState(task);
  return (
    <>
      <span className="flex items-center gap-2 font-mono text-xs text-ink-3 tabular">
        <PriorityIcon priority={task.priority} />
        <span>{boardKey}-{task.number}</span>
        <span className="sr-only">{PRIORITY[task.priority]?.label} priority</span>
      </span>
      <span className="mt-1 line-clamp-2 block text-sm leading-snug text-ink">{task.title}</span>
      {due && <span className={clsx('mt-2 inline-flex h-5 items-center rounded-xs px-1.5 text-xs font-medium', TONE[due.tone])}>{due.label}</span>}
    </>
  );
}

function Card({ task, lane, boardKey, members, canEdit, onOpen, onReassign }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `${task._id}:${lane}`, data: { task, from: lane }, disabled: !canEdit });
  const ref = `${boardKey}-${task.number}`;
  return (
    <li
      ref={setNodeRef}
      {...(canEdit ? { ...attributes, ...listeners, role: 'group', tabIndex: -1, 'aria-roledescription': 'draggable card' } : {})}
      className={clsx('rounded-lg bg-surface-2 p-3 shadow-card transition-opacity duration-150 motion-reduce:transition-none', canEdit && 'cursor-grab touch-manipulation', isDragging && 'opacity-40')}
    >
      <button type="button" onClick={() => onOpen(task._id)} className="block w-full rounded-md text-left outline-none focus-visible:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)]">
        <CardBody task={task} boardKey={boardKey} />
      </button>
      {canEdit && (
        <label className="mt-2 block">
          <span className="sr-only">Reassign {ref}</span>
          <select
            value=""
            onChange={(e) => e.target.value && onReassign(task, lane, e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            className="h-7 w-full cursor-pointer rounded-md bg-surface-3 px-1.5 text-xs text-ink-2 shadow-[0_0_0_1px_var(--line-2)] outline-none focus-visible:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] pointer-coarse:h-11 max-sm:text-[16px]"
          >
            <option value="">Reassign</option>
            {lane !== NONE && <option value={NONE}>Unassigned</option>}
            {members.filter((m) => m._id !== lane).map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
          </select>
        </label>
      )}
    </li>
  );
}

function Lane({ id, user, open, fair, scale, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const over = open.length > fair * 1.5 && open.length >= 3;
  const name = user ? user.name : 'Unassigned';
  return (
    <section aria-label={`${name}, ${open.length} open ${open.length === 1 ? 'task' : 'tasks'}${over ? ', overloaded' : ''}`} className="flex min-w-0 flex-col rounded-xl bg-surface-1 shadow-[0_0_0_1px_var(--line-1)]">
      <header className="px-3 pt-3 pb-2">
        <div className="flex items-center gap-2">
          {user ? <Avatar user={user} size={28} /> : <span className="inline-flex size-7 items-center justify-center rounded-full bg-hover-2 text-ink-3" aria-hidden><UserRound className="size-4" /></span>}
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{name}</h2>
          {over && <span className="inline-flex h-5 items-center rounded-xs bg-bad-soft px-1.5 text-xs font-medium text-bad">Overloaded</span>}
          <span className="font-mono text-xs text-ink-3 tabular">{open.length} open</span>
        </div>
        {user && (
          <div className="relative mt-2.5 h-1.5 rounded-full bg-hover-2" role="img" aria-label={`${open.length} open against a fair share of ${Math.round(fair * 10) / 10}`}>
            <div className={clsx('h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none', over ? 'bg-bad' : 'bg-ink-2')} style={{ width: `${Math.min(100, (open.length / scale) * 100)}%` }} />
            <span className="absolute -top-0.5 h-2.5 w-px bg-ink-4" style={{ left: `${Math.min(100, (fair / scale) * 100)}%` }} aria-hidden />
          </div>
        )}
      </header>
      <ul ref={setNodeRef} className={clsx('flex min-h-24 flex-1 flex-col gap-2 rounded-b-xl px-2 pt-1 pb-2 transition-[box-shadow,background-color] duration-150 motion-reduce:transition-none', isOver && 'bg-flame-soft shadow-[inset_0_0_0_1px_var(--flame-line)]')}>
        {children}
        {open.length === 0 && (
          <li className="flex min-h-20 items-center justify-center rounded-lg border border-dashed border-line-2 px-3 text-center text-xs text-ink-3">
            {user ? 'Nothing open' : 'Everything has an owner'}
          </li>
        )}
      </ul>
    </section>
  );
}

// Who is carrying what: one lane per person, open work only, draggable to hand a task over.
export default function TeamView() {
  const { board, canEdit, members, tasks, openTask } = useBoardCtx();
  const { update } = useTaskActions(board._id);
  const [active, setActive] = useState(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const { lanes, openCount, fair, scale } = useMemo(() => {
    const doneCols = new Set(board.columns.filter((c) => c.isDone).map((c) => c._id));
    const open = (tasks.data || []).filter((t) => !doneCols.has(t.column) && !t.completedAt);
    const by = Object.fromEntries([...members.map((m) => [m._id, []]), [NONE, []]]);
    open.forEach((t) => {
      const ids = (t.assignees || []).map((a) => a._id).filter((id) => id in by);
      (ids.length ? ids : [NONE]).forEach((id) => by[id].push(t));
    });
    const share = open.length / Math.max(members.length, 1);
    const biggest = Math.max(1, share * 1.5, ...members.map((m) => by[m._id].length));
    return { lanes: by, openCount: open.length, fair: share, scale: biggest };
  }, [tasks.data, members, board.columns]);

  const reassign = (task, from, to) => {
    if (from === to) return;
    const ref = `${board.key}-${task.number}`;
    const who = to === NONE ? null : members.find((m) => m._id === to);
    update.mutate(
      { id: task._id, assignees: nextAssignees(task, from, to) },
      { onSuccess: () => toast.success(who ? `${ref} reassigned to ${firstName(who.name)}` : `${ref} is now unassigned`) },
    );
  };

  const onDragEnd = ({ active: a, over }) => {
    setActive(null);
    if (over && a.data.current) reassign(a.data.current.task, a.data.current.from, over.id);
  };

  if (tasks.isLoading) {
    return (
      <div className="grid w-full max-w-[1180px] gap-3 px-4 py-5 sm:grid-cols-2 sm:px-6 lg:grid-cols-3" role="status" aria-label="Loading team">
        {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-60 rounded-xl" />)}
      </div>
    );
  }
  if (tasks.error) return <div className="w-full max-w-[1180px] px-4 py-5 sm:px-6"><ErrorState message={errorMessage(tasks.error)} onRetry={tasks.refetch} /></div>;
  if (openCount === 0) {
    return (
      <div className="w-full max-w-[1180px] px-4 py-5 sm:px-6">
        <EmptyState art="people" title="Assign tasks to see who's carrying what.">Open tasks appear here under whoever owns them.</EmptyState>
      </div>
    );
  }

  const lanesList = [...members.map((m) => ({ id: m._id, user: m })), { id: NONE, user: null }];
  return (
    <div className="w-full max-w-[1180px] px-4 py-5 sm:px-6">
      <p className="mb-3 text-xs text-ink-3">
        <span className="font-mono tabular">{openCount}</span> open across {members.length} {members.length === 1 ? 'person' : 'people'} · fair share <span className="font-mono tabular">{Math.round(fair * 10) / 10}</span> each
        {canEdit && ' · drag a card to hand it over, or use Reassign'}
      </p>
      <DndContext sensors={sensors} onDragStart={({ active: a }) => setActive(a.data.current?.task)} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
        <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lanesList.map(({ id, user }) => (
            <Lane key={id} id={id} user={user} open={lanes[id]} fair={fair} scale={scale}>
              {lanes[id].map((t) => <Card key={t._id} task={t} lane={id} boardKey={board.key} members={members} canEdit={canEdit} onOpen={openTask} onReassign={reassign} />)}
            </Lane>
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {active ? <div className="w-[280px] rotate-[1.5deg] rounded-lg bg-surface-2 p-3 shadow-lift"><CardBody task={active} boardKey={board.key} /></div> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
