import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { PriorityIcon } from '../../components/board/TaskBits';
import { buttonStyles } from '../../components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States';
import { useMyTasks } from '../../hooks/useBoards';
import { errorMessage } from '../../lib/api';
import { dueState, daysFromToday } from '../../lib/format';

const TONE = { bad: 'text-bad', flame: 'text-flame-text', warn: 'text-warn', muted: 'text-ink-3' };

// Days left in the current Mon-Sun week, so "This week" never reaches into next week.
const daysLeftInWeek = () => (7 - ((new Date().getDay() + 6) % 7) - 1);

function group(tasks) {
  const left = daysLeftInWeek();
  const g = { overdue: [], today: [], week: [], later: [], none: [] };
  tasks.forEach((t) => {
    if (!t.due) return g.none.push(t);
    const d = daysFromToday(t.due);
    if (d < 0) g.overdue.push(t);
    else if (d === 0) g.today.push(t);
    else if (d <= left) g.week.push(t);
    else g.later.push(t);
  });
  return g;
}

const SECTIONS = [
  { id: 'overdue', title: 'Overdue' },
  { id: 'today', title: 'Today' },
  { id: 'week', title: 'This week' },
  { id: 'later', title: 'Later' },
  { id: 'none', title: 'No date' },
];

function Row({ task }) {
  const due = dueState(task);
  return (
    <li>
      <Link to={`/app/b/${task.board._id}?task=${task._id}`} className="flex min-h-11 items-center gap-3 px-4 py-2 transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover">
        <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: task.board.color }} aria-hidden />
        <span className="hidden w-16 shrink-0 font-mono text-xs text-ink-3 tabular sm:block">{task.board.key}-{task.number}</span>
        <PriorityIcon priority={task.priority} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">{task.title}</span>
          <span className="block truncate text-xs text-ink-3 sm:hidden">
            <span className="font-mono">{task.board.key}-{task.number}</span>{due ? <> · <span className={clsx('font-mono', TONE[due.tone])}>{due.label}</span></> : ''}
          </span>
        </span>
        <span className="hidden max-w-[180px] truncate text-xs text-ink-3 sm:block">{task.board.name}</span>
        <span className={clsx('hidden w-28 shrink-0 text-right font-mono text-xs sm:block', due ? TONE[due.tone] : 'text-ink-3')}>{due ? due.label : '-'}</span>
      </Link>
    </li>
  );
}

export default function MyTasks() {
  const { data, isLoading, error, refetch } = useMyTasks();
  const g = useMemo(() => group(data || []), [data]);
  const boardCount = useMemo(() => new Set((data || []).map((t) => t.board._id)).size, [data]);

  return (
    <div className="mx-auto w-full max-w-[920px] px-4 py-8 sm:px-6 lg:py-10">
      <h1 className="font-display text-2xl font-semibold">My tasks</h1>
      <div className="mt-1.5 min-h-5 text-sm text-ink-3">
        {data ? (
          data.length ? (
            <>
              <span className="font-mono text-ink-2 tabular">{data.length}</span> open across <span className="font-mono text-ink-2 tabular">{boardCount}</span> {boardCount === 1 ? 'board' : 'boards'}
              {g.overdue.length > 0 && <>, <span className="font-medium text-bad"><span className="font-mono tabular">{g.overdue.length}</span> overdue</span></>}
            </>
          ) : 'Everything assigned to you, across all your boards.'
        ) : error ? null : <Skeleton className="h-4 w-48" />}
      </div>

      <div className="mt-8 flex flex-col gap-7">
        {isLoading ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Loading tasks">
            <Skeleton className="h-5 w-28" />
            {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-11" />)}
          </div>
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={refetch} />
        ) : data.length === 0 ? (
          <EmptyState
            art="inbox"
            title="Pick up your first task"
            action={<Link to="/app" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>Open your boards</Link>}
          >
            Tasks assigned to you, from every board, land here.
          </EmptyState>
        ) : (
          SECTIONS.filter((s) => g[s.id].length).map((s) => (
            <section key={s.id} aria-labelledby={`mt-${s.id}`}>
              <h2 id={`mt-${s.id}`} className={clsx('mb-2 flex items-baseline gap-2 px-1 text-sm font-medium', s.id === 'overdue' ? 'text-bad' : 'text-ink')}>
                {s.title} <span className={clsx('font-mono text-xs font-normal tabular', s.id === 'overdue' ? 'text-bad' : 'text-ink-3')}>{g[s.id].length}</span>
              </h2>
              <ul className="divide-y divide-line-1 overflow-hidden rounded-xl bg-surface-1 shadow-[0_0_0_1px_var(--line-1)]">
                {g[s.id].map((t) => <Row key={t._id} task={t} />)}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
