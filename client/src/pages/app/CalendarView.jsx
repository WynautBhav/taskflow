import { forwardRef, useMemo, useState } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import clsx from 'clsx';
import { useBoardCtx } from '../../components/board/BoardLayout';
import { columnColor } from '../../components/board/FlowStrip';
import { PriorityIcon } from '../../components/board/TaskBits';
import { AvatarStack } from '../../components/ui/Avatar';
import { Button, IconButton, buttonStyles } from '../../components/ui/Button';
import { EmptyState, ErrorState, Pill as Chip, Skeleton } from '../../components/ui/States';
import { keys, useTaskActions } from '../../hooks/useBoards';
import { errorMessage } from '../../lib/api';
import { daysFromToday, relativeDay } from '../../lib/format';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_PILLS = 3;
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const longFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// Mon-first grid: every day from the Monday on or before the 1st to the Sunday on or after the last day.
function monthDays(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const end = addDays(last, (7 - ((last.getDay() + 6) % 7) - 1) % 7);
  const days = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

const collide = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : closestCenter(args);
};

// A task pill: 22px, its column's status colour at low alpha, and a 2px tick on the left (the one place a left edge is allowed).
const PillFace = forwardRef(function PillFace({ task, color, shipped, overdue, solid, className, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      style={{ '--pill': overdue ? 'var(--bad)' : color, boxShadow: solid ? 'inset 2px 0 0 var(--pill), var(--shadow-lift)' : 'inset 2px 0 0 var(--pill)' }}
      className={clsx(
        'flex h-[22px] w-full min-w-0 items-center gap-1.5 rounded-xs pr-1.5 pl-2 text-left text-xs transition-colors duration-150 pointer-coarse:min-h-11',
        solid ? 'bg-surface-4' : 'bg-[color-mix(in_srgb,var(--pill)_14%,transparent)] [@media(hover:hover)]:hover:bg-[color-mix(in_srgb,var(--pill)_24%,transparent)]',
        className,
      )}
      {...props}
    >
      <PriorityIcon priority={task.priority} className="size-3" />
      <span className={clsx('truncate', shipped ? 'text-ink-3 line-through decoration-ink-4' : 'text-ink')}>{task.title}</span>
    </button>
  );
});

function Pill({ task, color, boardKey, shipped, overdue, draggable, onOpen }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task._id, disabled: !draggable });
  return (
    <PillFace
      ref={setNodeRef}
      task={task}
      color={color}
      shipped={shipped}
      overdue={overdue}
      onClick={() => onOpen(task._id)}
      aria-label={`${boardKey}-${task.number} ${task.title}${shipped ? ', shipped' : ''}${draggable ? '. Press space to pick up and move to another day' : ''}`}
      className={clsx(draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer', isDragging && 'opacity-30')}
      {...attributes}
      {...listeners}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(task._id);
        listeners?.onKeyDown?.(e);
      }}
    />
  );
}

// Hairlines are the cells' own top and left edges, so the grid never doubles a border.
function DayCell({ date, inMonth, isToday, tasks, expanded, onExpand, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: keyOf(date) });
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  const extra = tasks.length - MAX_PILLS;
  return (
    <li
      ref={setNodeRef}
      aria-label={`${longFmt.format(date)}, ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} due${isToday ? ', today' : ''}`}
      className={clsx(
        'flex min-h-[116px] flex-col gap-1 border-t border-l border-line-1 p-1.5 transition-colors duration-150 nth-[-n+7]:border-t-0 nth-[7n+1]:border-l-0',
        isOver ? 'bg-flame-soft shadow-[inset_0_0_0_1px_var(--flame-line)]' : isToday ? 'bg-flame-soft' : weekend && 'bg-surface-1',
      )}
    >
      <span
        className={clsx(
          'inline-flex size-6 items-center justify-center self-start rounded-full font-mono text-xs tabular',
          isToday ? 'bg-flame font-medium text-flame-ink' : inMonth ? 'text-ink' : 'text-ink-3',
        )}
        aria-hidden
      >
        {date.getDate()}
      </span>
      <div className="flex flex-col gap-1">{children}</div>
      {extra > 0 && (
        <button type="button" onClick={onExpand} className="mt-0.5 self-start rounded-xs px-1 text-xs text-ink-3 pointer-coarse:min-h-11 [@media(hover:hover)]:hover:text-ink">
          {expanded ? 'Show less' : `+${extra} more`}
        </button>
      )}
    </li>
  );
}

function Agenda({ tasks, boardKey, boardId, openTask }) {
  const today = startOfDay(new Date());
  const open = tasks.filter((t) => t.due);
  const overdue = open.filter((t) => !t.completedAt && daysFromToday(t.due) < 0);
  const groups = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(today, i);
    return { date: d, tasks: open.filter((t) => keyOf(new Date(t.due)) === keyOf(d)) };
  }).filter((g) => g.tasks.length);

  const Row = ({ t }) => (
    <li>
      <button type="button" onClick={() => openTask(t._id)} className="flex min-h-12 w-full items-center gap-2.5 px-4 py-2 text-left transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover">
        <PriorityIcon priority={t.priority} />
        <span className="min-w-0 flex-1">
          <span className={clsx('block truncate text-sm font-medium', t.completedAt ? 'text-ink-3 line-through decoration-ink-4' : 'text-ink')}>{t.title}</span>
          <span className="block font-mono text-xs text-ink-3 tabular">{boardKey}-{t.number}</span>
        </span>
        {t.assignees?.length > 0 && <AvatarStack users={t.assignees} size={22} max={2} />}
      </button>
    </li>
  );

  if (!groups.length && !overdue.length) {
    return (
      <EmptyState art="calendar" title="Plan the next two weeks" action={<Link to={`/app/b/${boardId}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Open the board</Link>}>
        Nothing is due in the next 14 days. Give a task a due date and it lands here.
      </EmptyState>
    );
  }
  const list = 'divide-y divide-line-1 overflow-hidden rounded-xl bg-surface-1 shadow-[0_0_0_1px_var(--line-1)]';
  return (
    <div className="flex flex-col gap-5">
      {overdue.length > 0 && (
        <section aria-label="Overdue">
          <h2 className="mb-1.5 flex items-baseline gap-2 px-1 text-sm font-medium text-bad">Overdue <span className="font-mono text-xs tabular">{overdue.length}</span></h2>
          <ul className={list}>{overdue.map((t) => <Row key={t._id} t={t} />)}</ul>
        </section>
      )}
      {groups.map((g) => (
        <section key={keyOf(g.date)} aria-label={longFmt.format(g.date)}>
          <h2 className="mb-1.5 flex items-baseline gap-2 px-1 text-sm font-medium">
            {relativeDay(g.date)}
            <span className="font-mono text-xs font-normal text-ink-3">{daysFromToday(g.date) <= 1 ? longFmt.format(g.date) : dateFmt.format(g.date)}</span>
          </h2>
          <ul className={list}>{g.tasks.map((t) => <Row key={t._id} t={t} />)}</ul>
        </section>
      ))}
    </div>
  );
}

// Due dates on a month grid. Drag a task to another day to reschedule it (editors only).
export default function CalendarView() {
  const { board, canEdit, tasks, openTask } = useBoardCtx();
  const qc = useQueryClient();
  const { update } = useTaskActions(board._id);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [expanded, setExpanded] = useState(null);
  const [activeId, setActiveId] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  );

  const list = tasks.data || [];
  const doneIds = useMemo(() => new Set(board.columns.filter((c) => c.isDone).map((c) => c._id)), [board.columns]);
  const isShipped = (t) => !!t.completedAt || doneIds.has(t.column);
  const days = useMemo(() => monthDays(month), [month]);
  const byDay = useMemo(() => {
    const m = {};
    list.forEach((t) => {
      if (t.due) (m[keyOf(new Date(t.due))] ||= []).push(t);
    });
    return m;
  }, [list]);
  const undated = list.filter((t) => !t.due).length;
  const colorOf = useMemo(() => {
    const m = {};
    board.columns.forEach((c) => { m[c._id] = columnColor(board.columns, c); });
    return m;
  }, [board.columns]);
  const overdueCount = list.filter((t) => t.due && !isShipped(t) && daysFromToday(t.due) < 0).length;
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
  const inThisMonth = list.filter((t) => t.due && keyOf(new Date(t.due)).startsWith(monthKey)).length;
  const todayKey = keyOf(new Date());
  const activeTask = activeId && list.find((t) => t._id === activeId);

  const shift = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const goToday = () => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

  const onDragEnd = ({ active, over }) => {
    setActiveId(null);
    if (!over) return;
    const task = list.find((t) => t._id === active.id);
    if (!task || (task.due && keyOf(new Date(task.due)) === over.id)) return;
    const [y, m, d] = String(over.id).split('-').map(Number);
    const due = new Date(y, m - 1, d, 18, 0, 0, 0).toISOString();
    // Show the new day straight away; put it back if the server says no.
    const prev = qc.getQueryData(keys.tasks(board._id));
    qc.setQueryData(keys.tasks(board._id), (l) => l?.map((t) => (t._id === task._id ? { ...t, due } : t)));
    update.mutate({ id: task._id, due }, { onError: () => qc.setQueryData(keys.tasks(board._id), prev) });
  };

  if (tasks.isLoading) {
    return (
      <div className="px-4 py-5 sm:px-6" role="status" aria-label="Loading calendar">
        <Skeleton className="h-8 w-64" />
        <div className="mt-4 hidden overflow-hidden rounded-xl shadow-[0_0_0_1px_var(--line-1)] md:block">
          <Skeleton className="h-8 rounded-none" />
          <Skeleton className="h-[528px] rounded-none" />
        </div>
        <div className="mt-4 flex flex-col gap-2 md:hidden">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12" />)}
        </div>
      </div>
    );
  }
  if (tasks.error) return <div className="px-4 py-5 sm:px-6"><ErrorState message={errorMessage(tasks.error)} onRetry={tasks.refetch} /></div>;

  const noDates = !list.some((t) => t.due);

  return (
    <div className="px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="min-w-[11ch] font-display text-xl font-semibold">
          <span className="hidden md:inline">{monthFmt.format(month)}</span>
          <span className="md:hidden">Next 14 days</span>
        </h2>
        <div className="hidden items-center gap-0.5 rounded-lg bg-surface-2 p-0.5 shadow-card md:flex">
          <IconButton label="Previous month" onClick={() => shift(-1)} className="size-8"><ChevronLeft className="size-4" /></IconButton>
          <Button variant="ghost" size="sm" onClick={goToday}>Today</Button>
          <IconButton label="Next month" onClick={() => shift(1)} className="size-8"><ChevronRight className="size-4" /></IconButton>
        </div>
        {overdueCount > 0 && <Chip tone="bad"><span className="font-mono tabular">{overdueCount}</span>&nbsp;overdue</Chip>}
        <p className="text-xs text-ink-3 md:ml-auto">
          <span className="hidden md:inline"><span className="font-mono text-ink-2 tabular">{inThisMonth}</span> due this month · </span>
          No date <span className="font-mono tabular">{undated}</span>
        </p>
      </div>

      {noDates ? (
        <div className="mt-4">
          <EmptyState art="calendar" title="Give a task a due date" action={<Link to={`/app/b/${board._id}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Open the board</Link>}>
            Tasks with a due date appear on the day they are due.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="mt-4 md:hidden">
            <Agenda tasks={list} boardKey={board.key} boardId={board._id} openTask={openTask} />
          </div>

          <div className="mt-4 hidden md:block">
            <DndContext
              sensors={sensors}
              collisionDetection={collide}
              onDragStart={({ active }) => setActiveId(active.id)}
              onDragEnd={onDragEnd}
              onDragCancel={() => setActiveId(null)}
            >
              <div className="overflow-hidden rounded-xl shadow-[0_0_0_1px_var(--line-1)]">
                <div className="grid grid-cols-7 border-b border-line-1" aria-hidden>
                  {WEEKDAYS.map((w, i) => (
                    <div key={w} className={clsx('px-2.5 py-1.5 text-xs text-ink-3', i > 4 && 'bg-surface-1')}>{w}</div>
                  ))}
                </div>
                <ol className="grid grid-cols-7">
                  {days.map((d) => {
                    const k = keyOf(d);
                    const dayTasks = byDay[k] || [];
                    const open = expanded === k;
                    return (
                      <DayCell key={k} date={d} inMonth={d.getMonth() === month.getMonth()} isToday={k === todayKey} tasks={dayTasks} expanded={open} onExpand={() => setExpanded(open ? null : k)}>
                        {(open ? dayTasks : dayTasks.slice(0, MAX_PILLS)).map((t) => {
                          const shipped = isShipped(t);
                          return (
                            <Pill
                              key={t._id}
                              task={t}
                              color={colorOf[t.column] || 'var(--status-backlog)'}
                              boardKey={board.key}
                              shipped={shipped}
                              overdue={!shipped && daysFromToday(t.due) < 0}
                              draggable={canEdit && !shipped}
                              onOpen={openTask}
                            />
                          );
                        })}
                      </DayCell>
                    );
                  })}
                </ol>
              </div>
              <DragOverlay dropAnimation={null}>
                {activeTask ? <PillFace tabIndex={-1} solid task={activeTask} color={colorOf[activeTask.column] || 'var(--status-backlog)'} shipped={isShipped(activeTask)} className="cursor-grabbing" /> : null}
              </DragOverlay>
            </DndContext>
            {canEdit && <p className="mt-2 text-xs text-ink-3">Drag a task to another day to move its due date.</p>}
          </div>
        </>
      )}
    </div>
  );
}
