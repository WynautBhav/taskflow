import { useMemo } from 'react';
import clsx from 'clsx';
import { ErrorState, Skeleton } from '../ui/States';
import { errorMessage } from '../../lib/api';
import { ageLabel, agingTone, dayCount, plural } from './chartUtils';
import { Panel } from './chartKit';

const BAR = { calm: 'bg-ink/55', watch: 'bg-warn', late: 'bg-bad' };
const AGE = { calm: 'text-muted', watch: 'text-warn', late: 'font-medium text-bad' };

// The oldest work in progress, each against the board's 85% line. Same colours as the dots on the cards.
export function AgingList({ query, tasks, board, onOpen }) {
  const { data } = query;
  const byId = useMemo(() => new Map((tasks ?? []).map((t) => [t._id, t])), [tasks]);
  const rows = useMemo(
    () =>
      Object.entries(data?.aging ?? {})
        .map(([id, age]) => ({ task: byId.get(id), age }))
        .filter((r) => r.task && !r.task.completedAt)
        .sort((a, b) => b.age - a.age)
        .slice(0, 8),
    [data, byId],
  );
  const scale = Math.max(data?.sle ?? 0, ...rows.map((r) => r.age), 1) * 1.1;
  const intake = board?.columns?.find((c) => !c.isDone)?.name ?? 'the first column';

  let body;
  if (query.isLoading) body = <Skeleton className="h-[160px]" />;
  else if (query.isError && !data) body = <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />;
  else if (!rows.length) {
    body = (
      <p className="rounded-lg border border-dashed border-line-strong px-4 py-5 text-[14px] text-muted">
        Nothing in progress. A task&apos;s clock starts when it leaves {intake}.
      </p>
    );
  } else {
    body = (
      <>
        <ol className="space-y-1">
          {rows.map(({ task, age }) => {
            const tone = agingTone(age, data.sle, data.p50);
            return (
              <li key={task._id}>
                <button
                  type="button"
                  onClick={() => onOpen(task._id)}
                  className="block w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-panel focus-visible:bg-panel"
                >
                  <span className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate">
                      <span className="text-muted tabular">{board.key}-{task.number}</span> <span className="text-ink">{task.title}</span>
                    </span>
                    <span className={clsx('shrink-0 tabular', AGE[tone])}>{ageLabel(age)}</span>
                  </span>
                  <span className="mt-1.5 block h-1.5 rounded-full bg-panel-2" aria-hidden>
                    <span className={clsx('block h-full w-full origin-left rounded-full', BAR[tone])} style={{ transform: 'scaleX(' + Math.min(1, age / scale) + ')' }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-[13px] text-muted">
          {data.sle != null
            ? 'Red means older than 85% of finished tasks took (' + dayCount(data.sle) + '). Amber is past the median (' + dayCount(data.p50) + ').'
            : 'The red and amber lines appear after ' + plural(data.needForSle, 'finished task') + ': ' + data.measured + '/' + data.needForSle + '.'}
        </p>
      </>
    );
  }
  return (
    <Panel title="Oldest work in progress" note="How long each started task has been open.">
      {body}
    </Panel>
  );
}
