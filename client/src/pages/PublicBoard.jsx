import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { api } from '../lib/api';
import { PRIORITY } from '../lib/format';
import { ErrorState, Skeleton } from '../components/ui/States';

const dueText = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

function Card({ task, boardKey, done }) {
  const p = PRIORITY[task.priority];
  return (
    <li className="rounded-lg bg-surface-3 p-3 shadow-card">
      <div className="flex items-center justify-between gap-2 font-mono text-xs text-ink-3">
        <span>{boardKey}-{task.number}</span>
        {p && task.priority !== 'medium' && (
          <span className="inline-flex items-center gap-1.5 font-sans" style={{ color: p.color }}>
            <span className="size-1.5 rounded-full bg-current" aria-hidden />{p.label}
          </span>
        )}
      </div>
      <p className={done ? 'mt-1 text-sm text-ink-3 line-through' : 'mt-1 text-sm text-ink'}>{task.title}</p>
      {(task.assignees?.length > 0 || task.dueDate) && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-3">
          <span className="flex -space-x-1.5">
            {task.assignees?.map((a, i) => (
              <span key={i} className="inline-flex size-6 items-center justify-center rounded-full bg-hover-2 text-2xs font-medium text-ink-2 ring-2 ring-surface-3" title={a}>{a}</span>
            ))}
          </span>
          {task.dueDate && <span>{dueText(task.dueDate)}</span>}
        </div>
      )}
    </li>
  );
}

// Read-only live view behind a share link. No login, no names: initials only.
export default function PublicBoard() {
  const { token } = useParams();
  const q = useQuery({
    queryKey: ['public-board', token],
    queryFn: async () => (await api.get(`/share/public/${token}`)).data,
    refetchInterval: 2500,
    refetchIntervalInBackground: false,
    retry: (n, e) => !(axios.isAxiosError(e) && e.response?.status === 404) && n < 2,
  });
  const gone = axios.isAxiosError(q.error) && q.error.response?.status === 404;

  if (q.isLoading) {
    return (
      <main className="min-h-svh bg-canvas px-4 py-6" role="status" aria-label="Loading board">
        <Skeleton className="h-7 w-56" />
        <div className="mt-6 flex gap-3 overflow-hidden">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 w-[82vw] shrink-0 rounded-xl sm:w-72" />)}</div>
      </main>
    );
  }
  if (gone) {
    return (
      <main className="grid min-h-svh place-items-center bg-canvas px-4 text-ink">
        <div className="text-center">
          <h1 className="font-display text-xl font-semibold">This link was turned off</h1>
          <p className="mt-1 text-sm text-ink-3">Ask the board owner for a new one.</p>
        </div>
      </main>
    );
  }
  if (q.error && !q.data) {
    return <main className="grid min-h-svh place-items-center bg-canvas px-4"><ErrorState message="This board could not be loaded." onRetry={q.refetch} /></main>;
  }

  const { board, tasks } = q.data;
  return (
    <main className="min-h-svh bg-canvas text-ink">
      <header className="flex items-center justify-between gap-3 px-4 pt-5 pb-3 sm:px-6">
        <div className="min-w-0">
          <p className="font-mono text-xs text-ink-3">{board.key}</p>
          <h1 className="font-display truncate text-2xl leading-tight font-semibold">{board.name}</h1>
        </div>
        <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-hover-2 px-2.5 text-xs text-ink-2">
          <span className={q.isError ? 'size-1.5 rounded-full bg-warn' : 'tf-live size-1.5 rounded-full bg-good text-good'} aria-hidden />
          {q.isError ? 'Reconnecting…' : 'Live · read-only'}
        </span>
      </header>
      <div className="flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-4 pb-8 sm:px-6" tabIndex={0} role="region" aria-label="Board columns">
        {board.columns.map((c) => {
          const items = tasks.filter((t) => t.column === c._id);
          return (
            <section key={c._id} aria-label={c.name} className="w-[82vw] max-w-80 shrink-0 snap-start rounded-xl bg-surface-1 p-2 shadow-[0_0_0_1px_var(--line-1)] sm:w-72">
              <h2 className="flex items-center justify-between px-1.5 py-1.5 text-sm font-medium">
                {c.name}<span className="font-mono text-xs font-normal text-ink-3">{items.length}</span>
              </h2>
              <ul className="flex flex-col gap-2">
                {items.map((t) => <Card key={t._id} task={t} boardKey={board.key} done={c.isDone} />)}
              </ul>
              {!items.length && <p className="px-1.5 py-4 text-xs text-ink-4">Nothing here</p>}
            </section>
          );
        })}
      </div>
    </main>
  );
}
