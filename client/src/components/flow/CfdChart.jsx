import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { columnColor } from '../board/FlowStrip';
import { ErrorState, Skeleton } from '../ui/States';
import { errorMessage } from '../../lib/api';
import { EmptyPlot, Panel, TipBox } from './chartKit';
import { AXIS, AXIS_LINE, longDate, plural, shortDate, useChartMotion } from './chartUtils';

const RANGES = [14, 30, 90];

function Tip({ active, label, payload, columns }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <TipBox title={longDate(label)}>
      <ul className="space-y-0.5">
        {columns.map((c) => (
          <li key={c._id} className="flex items-center justify-between gap-6">
            <span className="inline-flex items-center gap-1.5 text-muted">
              <span className="size-2 rounded-[2px]" style={{ background: c.swatch }} aria-hidden />
              {c.name}
            </span>
            <span className="font-medium text-ink tabular">{row[c._id]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 flex justify-between border-t border-line pt-1.5 text-muted">
        <span>All tasks</span>
        <span className="font-medium text-ink tabular">{row.total}</span>
      </p>
    </TipBox>
  );
}

// One sentence of what the picture says, worked out from the same numbers (never from a template).
function insight(rows, wipIds) {
  if (rows.length < 2) return null;
  const wip = (r) => wipIds.reduce((n, id) => n + (r[id] ?? 0), 0);
  const now = wip(rows.at(-1));
  const before = wip(rows[Math.max(0, rows.length - 8)]);
  const span = Math.min(7, rows.length - 1);
  if (now === 0 && before === 0) return 'Nothing has been in progress this week.';
  if (now === before) return `${plural(now, 'task')} in progress, the same as ${span} days ago.`;
  return plural(now, 'task') + ' in progress, ' + (now > before ? 'up' : 'down') + ' from ' + before + ' (' + span + ' days ago). A widening middle band means work is piling up.';
}

export function CfdChart({ query, days, onDays, columns: boardColumns, boardId }) {
  const motion = useChartMotion();
  const { data } = query;

  // Bottom of the stack is Done, top is the first column: the stack's outer edge is every task that exists.
  const columns = useMemo(() => {
    const list = data?.columns ?? boardColumns ?? [];
    return list.map((c) => ({ ...c, swatch: columnColor(list, c) }));
  }, [data, boardColumns]);
  const stack = useMemo(() => [...columns].reverse(), [columns]);
  // Start one day before the first activity: the empty weeks before a board existed would only squash the picture.
  const rows = useMemo(() => {
    const all = (data?.days ?? []).map((d) => ({ day: d.day, total: d.total, ...d.counts }));
    const first = all.findIndex((r) => r.total > 0);
    return first > 1 ? all.slice(first - 1) : all;
  }, [data]);
  const wipIds = columns.filter((c, i) => !c.isDone && i > columns.findIndex((x) => !x.isDone)).map((c) => c._id);
  const last = rows.at(-1);

  const picker = (
    <div role="group" aria-label="Time range" className="inline-flex rounded-lg border border-line-strong bg-surface p-0.5">
      {RANGES.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={days === n}
          onClick={() => onDays(n)}
          className={`h-8 min-w-11 rounded-md px-2.5 text-[13px] font-medium transition-colors ${days === n ? 'bg-ink text-white' : 'text-muted hover:text-ink'}`}
        >
          {n}d
        </button>
      ))}
    </div>
  );

  let body;
  if (query.isLoading) body = <Skeleton className="h-[280px]" />;
  else if (query.isError && !data) body = <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />;
  else if (!data.hasData) {
    body = (
      <EmptyPlot
        title="No history yet"
        action={
          <Link
            to={'/app/b/' + boardId}
            className="inline-flex h-8 items-center rounded-[var(--radius)] border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink transition-[background-color,transform] hover:bg-panel active:scale-[0.97]"
          >
            Open the board
          </Link>
        }
      >
        Every time a card is made, moved or deleted it is recorded. Move a few cards and the bands grow here.
      </EmptyPlot>
    );
  } else {
    body = (
      <>
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]" aria-label="Columns, with today's counts">
          {columns.map((c) => (
            <li key={c._id} className="inline-flex items-center gap-1.5 text-muted">
              <span className="size-2.5 rounded-[3px]" style={{ background: c.swatch }} aria-hidden />
              {c.name}
              <span className="font-medium text-ink tabular">{last?.[c._id] ?? 0}</span>
            </li>
          ))}
        </ul>
        <div className="h-[240px] sm:h-[300px]" role="img" aria-label={`Cumulative flow over the last ${days} days. Today ${last?.total ?? 0} tasks: ${columns.map((c) => `${c.name} ${last?.[c._id] ?? 0}`).join(', ')}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
              <XAxis dataKey="day" tickFormatter={shortDate} tick={AXIS} tickLine={false} axisLine={AXIS_LINE} interval="preserveStartEnd" minTickGap={32} />
              <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
              <Tooltip content={<Tip columns={columns} />} cursor={{ stroke: 'var(--ink)', strokeOpacity: 0.25 }} />
              {stack.map((c) => (
                <Area key={c._id} type="linear" dataKey={c._id} name={c.name} stackId="flow" fill={c.swatch} fillOpacity={1} stroke="var(--surface)" strokeWidth={1} {...motion} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {insight(rows, wipIds) && <p className="mt-3 text-[13px] text-muted">{insight(rows, wipIds)}</p>}
      </>
    );
  }

  return (
    <Panel title="Cumulative flow" note="How many tasks sat in each column at the end of each day. The band width is work in progress." action={picker}>
      {body}
    </Panel>
  );
}
