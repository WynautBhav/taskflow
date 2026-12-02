import { useMemo } from 'react';
import NumberFlow from '@number-flow/react';

const STAGES = ['backlog', 'todo', 'doing', 'review'];
const BY_NAME = [
  [/back ?log|icebox|ideas?/i, 'backlog'],
  [/review|qa|test|verify/i, 'review'],
  [/progress|doing|wip|active|build/i, 'doing'],
  [/to ?do|next|ready|planned/i, 'todo'],
];

// A column's status colour: by its name when it says what it is, else by its place in the flow. Done is always green.
export function columnColor(columns, col) {
  if (col.isDone) return 'var(--status-done)';
  const named = BY_NAME.find(([re]) => re.test(col.name));
  if (named) return `var(--status-${named[1]})`;
  const open = columns.filter((c) => !c.isDone);
  const i = Math.max(0, open.findIndex((c) => c._id === col._id));
  return `var(--status-${STAGES[Math.min(STAGES.length - 1, Math.round((i / Math.max(1, open.length - 1)) * (STAGES.length - 1)))]})`;
}

// The board's signature: one bar showing where the work sits right now, column by column.
// It re-flows the moment anyone moves a card, so a remote drag is visible even off-screen.
export function FlowStrip({ columns = [], tasks = [] }) {
  const counts = useMemo(() => {
    const c = Object.fromEntries(columns.map((col) => [col._id, 0]));
    tasks.forEach((t) => {
      if (t.column in c) c[t.column] += 1;
    });
    return c;
  }, [columns, tasks]);
  const total = tasks.length;
  const done = columns.filter((c) => c.isDone).reduce((n, c) => n + counts[c._id], 0);
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="mt-5">
      <div className="flex items-baseline gap-2 text-xs text-ink-3">
        <NumberFlow value={pct} suffix="%" className="font-display text-xl font-medium text-ink tabular" />
        <span>shipped</span>
        <span aria-hidden>·</span>
        <span className="font-mono"><NumberFlow value={done} /> of <NumberFlow value={total} /> tasks</span>
      </div>
      <div className="mt-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={columns.map((c) => `${c.name} ${counts[c._id]}`).join(', ')}>
        {total === 0 && <span className="flex-1 rounded-full bg-hover-2" />}
        {columns.map((c) =>
          counts[c._id] ? (
            <span
              key={c._id}
              className="h-full rounded-full"
              style={{ flexGrow: counts[c._id], flexBasis: 0, background: columnColor(columns, c) }}
              title={`${c.name}: ${counts[c._id]}`}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
        {columns.map((c) => (
          <li key={c._id} className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full" style={{ background: columnColor(columns, c) }} aria-hidden />
            {c.name} <span className="font-mono text-ink-2 tabular">{counts[c._id]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
