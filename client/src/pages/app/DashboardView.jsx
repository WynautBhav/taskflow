import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import NumberFlow from '@number-flow/react';
import { RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import { useBoardCtx } from '../../components/board/BoardLayout';
import { columnColor } from '../../components/board/FlowStrip';
import { Avatar } from '../../components/ui/Avatar';
import { Button, buttonStyles } from '../../components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/States';
import { useActivity, useDashboard } from '../../hooks/useBoards';
import { errorMessage } from '../../lib/api';
import { PRIORITIES, PRIORITY, ago, firstName } from '../../lib/format';

// Chart text and lines come from the token layer, so both themes follow.
const AXIS = { fontSize: 11, fill: 'var(--ink-3)' };
const GRID = 'var(--line-1)';
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const parseDay = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export function Panel({ title, note, children, className }) {
  return (
    <section className={clsx('min-w-0 rounded-xl bg-surface-1 p-5 shadow-[0_0_0_1px_var(--line-1)]', className)}>
      <header className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium text-ink">{title}</h2>
        {note && <p className="text-xs text-ink-3">{note}</p>}
      </header>
      {children}
    </section>
  );
}

// Plain tooltip: label and value on one line, no arrow.
export function Tip({ active, payload, label, format }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg bg-surface-4 px-2.5 py-1.5 text-xs shadow-pop">
      <span className="text-ink-3">{format ? format(label, payload) : label}</span>{' '}
      <span className="font-mono font-medium text-ink tabular">{payload.map((p) => `${p.value} ${p.name !== 'value' && payload.length > 1 ? p.name : ''}`.trim()).join(' · ')}</span>
    </div>
  );
}

// Cache proof for the demo: which layer answered, and the running hit/miss counts.
export function CacheChip({ xCache, cache, onRefresh, refreshing }) {
  const hit = (xCache || cache?.status) === 'HIT';
  const status = xCache || cache?.status;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={clsx('inline-flex h-5 items-center rounded-xs px-1.5 text-xs font-medium whitespace-nowrap', hit ? 'bg-flame-soft text-flame-text' : 'bg-hover-2 text-ink-2')}
        title="Served from the cache (HIT) or computed fresh (MISS)"
      >
        Cache {status || '-'}{cache?.backend ? ` · ${cache.backend}` : ''}
      </span>
      {cache && <span className="font-mono text-xs text-ink-3 tabular">{cache.hits} hits · {cache.misses} misses</span>}
      {onRefresh && (
        <Button size="sm" variant="ghost" onClick={onRefresh} className="h-7 px-2 text-xs" aria-label="Reload the figures">
          <RefreshCw className={clsx('size-3.5', refreshing && 'animate-spin')} /> Reload
        </Button>
      )}
    </div>
  );
}

export function Kpis({ items }) {
  return (
    <dl className={clsx('grid grid-cols-2 gap-3', items.length === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
      {items.map((k, i) => (
        <div key={k.label} className={clsx('rounded-lg bg-surface-2 p-4 shadow-card', items.length % 2 && i === items.length - 1 && 'col-span-2 lg:col-span-1')}>
          <dt className="text-xs text-ink-3">{k.label}</dt>
          <dd className={clsx('mt-1.5 flex items-baseline font-display text-2xl leading-none font-semibold tabular', k.bad ? 'text-bad' : 'text-ink')}>
            <NumberFlow value={Number(k.value) || 0} />
            {k.unit && <span className="ml-1.5 text-xs font-normal text-ink-3">{k.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function KpiSkeleton({ n = 4 }) {
  return (
    <div className={clsx('grid grid-cols-2 gap-3', n === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4')} role="status" aria-label="Loading figures">
      {Array.from({ length: n }, (_, i) => <Skeleton key={i} className={clsx('h-[78px] rounded-lg', n % 2 && i === n - 1 && 'col-span-2 lg:col-span-1')} />)}
    </div>
  );
}

function OpenBoard({ boardId, children = 'Open the board' }) {
  return <Link to={`/app/b/${boardId}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>{children}</Link>;
}

function Burndown({ data }) {
  const rows = data.map((d) => ({ day: d.day, open: d.open, label: dayFmt.format(parseDay(d.day)) }));
  const last = rows[rows.length - 1];
  return (
    <div className="h-[300px]" role="img" aria-label={`Open tasks over the last 14 days. Today ${last?.open ?? 0} open.`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 24, right: 64, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={28} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} tickCount={5} domain={[0, (m) => Math.max(4, Math.ceil(m * 1.2))]} />
          <Tooltip cursor={{ stroke: 'var(--line-3)' }} content={<Tip />} />
          <Line type="linear" dataKey="open" name="open" stroke="var(--flame)" strokeWidth={2} dot={false} activeDot={{ r: 4, fill: 'var(--flame)', stroke: 'var(--surface-1)', strokeWidth: 2 }} isAnimationActive={false} />
          {last && (
            <ReferenceDot x={last.label} y={last.open} r={4} fill="var(--flame)" stroke="var(--surface-1)" strokeWidth={2} label={{ value: `Today, ${last.open} open`, position: 'top', fill: 'var(--ink)', fontSize: 12, fontWeight: 500 }} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function Workload({ rows, byId }) {
  const data = rows.map((r) => ({ id: r.user._id, user: r.user, open: r.open, done: r.done }));
  if (!data.some((r) => r.open + r.done > 0)) {
    return (
      <EmptyState art="people" title="Assign a task" className="border-0">
        Once a task has an owner, their share of the work shows here.
      </EmptyState>
    );
  }
  const Tick = ({ x, y, payload }) => {
    const u = byId[payload.value] || data.find((d) => d.id === payload.value)?.user;
    return (
      <foreignObject x={x - 92} y={y - 12} width={88} height={24}>
        <div className="flex h-6 items-center justify-end gap-1.5 text-sm text-ink-2">
          <span className="truncate">{firstName(u?.name)}</span>
          <Avatar user={u} size={20} />
        </div>
      </foreignObject>
    );
  };
  return (
    <>
      <div className="mb-3 flex gap-4 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-xs bg-ink-2" /> Open</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-xs bg-line-3" /> Done</span>
      </div>
      <div style={{ height: Math.max(220, data.length * 40 + 8) }} role="img" aria-label={`Workload: ${data.map((d) => `${firstName(d.user?.name)} ${d.open} open, ${d.done} done`).join('; ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barCategoryGap={10}>
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis type="category" dataKey="id" width={96} tick={<Tick />} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: 'var(--hover)' }} content={<Tip format={(_, p) => firstName(p[0]?.payload?.user?.name)} />} />
            <Bar dataKey="open" name="open" stackId="w" fill="var(--ink-2)" stroke="var(--surface-1)" strokeWidth={1} barSize={14} isAnimationActive={false} />
            <Bar dataKey="done" name="done" stackId="w" fill="var(--line-3)" stroke="var(--surface-1)" strokeWidth={1} barSize={14} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

// Horizontal bars with the count printed at the end of each, zero included.
function Bars({ data, label }) {
  return (
    <div style={{ height: 220 }} role="img" aria-label={`${label}: ${data.map((d) => `${d.name} ${d.count}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, bottom: 0, left: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide allowDecimals={false} domain={[0, (m) => Math.max(m, 1)]} />
          <YAxis type="category" dataKey="name" width={92} tick={{ ...AXIS, fill: 'var(--ink-2)', fontSize: 12 }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: 'var(--hover)' }} content={<Tip />} />
          <Bar dataKey="count" name="tasks" barSize={12} radius={[0, 3, 3, 0]} isAnimationActive={false} minPointSize={0}>
            {data.map((d) => <Cell key={d.name} fill={d.fill} />)}
            <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: 'var(--ink-2)', fontFamily: 'var(--font-mono)' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const VERB = { created: 'created', moved: 'moved', completed: 'shipped', assigned: 'assigned', commented: 'commented on', updated: 'updated', deleted: 'deleted', joined: 'joined the board' };

function ActivityList({ boardKey, openTask }) {
  const { board } = useBoardCtx();
  const q = useActivity(board._id);
  const [all, setAll] = useState(false);
  if (q.isLoading) {
    return (
      <div className="flex flex-col gap-1" role="status" aria-label="Loading activity">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[52px]" />)}
      </div>
    );
  }
  if (q.error) return <ErrorState message={errorMessage(q.error)} onRetry={q.refetch} className="border-0" />;
  const items = q.data || [];
  if (!items.length) {
    return (
      <EmptyState art="inbox" title="Make the first move" className="border-0">
        Create or move a card and it shows up here.
      </EmptyState>
    );
  }
  const shown = all ? items : items.slice(0, 5);
  return (
    <>
      <ul className="flex flex-col">
        {shown.map((a) => {
          const canOpen = a.task?._id && a.verb !== 'deleted';
          const body = (
            <>
              <Avatar user={a.actor} size={24} className="mt-0.5" />
              <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug text-ink-2">
                <b className="font-medium text-ink">{firstName(a.actor?.name)}</b> {VERB[a.verb] || a.verb}
                {a.task && <> <span className="font-mono text-xs text-ink-3 tabular">{boardKey}-{a.task.number}</span> <span className="text-ink">{a.task.title}</span></>}
              </span>
              <span className="mt-0.5 w-[4.5rem] shrink-0 text-right font-mono text-xs text-ink-3">{ago(a.createdAt)}</span>
            </>
          );
          return (
            <li key={a._id}>
              {canOpen ? (
                <button type="button" onClick={() => openTask(a.task._id)} className="flex w-full items-start gap-2.5 rounded-lg px-1.5 py-2 text-left transition-colors duration-150 pointer-coarse:min-h-11 [@media(hover:hover)]:hover:bg-hover">{body}</button>
              ) : (
                <div className="flex items-start gap-2.5 px-1.5 py-2">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {items.length > 5 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-1 rounded-md px-1.5 py-1 text-xs font-medium text-ink-2 pointer-coarse:min-h-11 [@media(hover:hover)]:hover:text-ink">
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </>
  );
}

function Loading() {
  return (
    <div className="flex w-full max-w-[1180px] flex-col gap-4 px-4 py-5 sm:px-6" role="status" aria-label="Loading dashboard">
      <KpiSkeleton />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-[364px] rounded-xl lg:col-span-2" />
        <Skeleton className="h-[364px] rounded-xl" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-[300px] rounded-xl" />
        <Skeleton className="h-[300px] rounded-xl" />
        <Skeleton className="h-[300px] rounded-xl" />
      </div>
    </div>
  );
}

// The board's health on one screen: what is open, who has it, and where it sits.
export default function DashboardView() {
  const { board, openTask, byId } = useBoardCtx();
  const q = useDashboard(board._id);
  const d = q.data;

  const columns = useMemo(
    () => (d?.byColumn || []).map((c) => {
      const col = board.columns.find((x) => x._id === c.columnId);
      return { name: c.name, count: c.count, fill: col ? columnColor(board.columns, col) : 'var(--ink-2)' };
    }),
    [d, board.columns],
  );
  const priorities = useMemo(
    () => PRIORITIES.map((p) => ({ name: PRIORITY[p].label, count: d?.byPriority?.find((x) => x.priority === p)?.count || 0, fill: PRIORITY[p].color })),
    [d],
  );

  if (q.isLoading) return <Loading />;
  if (q.error) return <div className="w-full max-w-[1180px] px-4 py-5 sm:px-6"><ErrorState message={errorMessage(q.error)} onRetry={q.refetch} /></div>;

  const empty = (d.total ?? 0) === 0;

  return (
    <div className="flex w-full max-w-[1180px] flex-col gap-4 px-4 py-5 sm:px-6">
      <Kpis
        items={[
          { label: 'Open', value: d.open ?? 0 },
          { label: 'Shipped this week', value: d.doneThisWeek ?? 0 },
          { label: 'Overdue', value: d.overdue ?? 0, bad: d.overdue > 0 },
          { label: 'Due in 48 hours', value: d.dueSoon ?? 0 },
        ]}
      />
      <CacheChip xCache={d.xCache} cache={d.cache} onRefresh={() => q.refetch()} refreshing={q.isFetching} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Burndown" note="Open tasks, last 14 days" className="lg:col-span-2">
          {empty ? (
            <EmptyState art="chart" title="Add a task to start the chart" action={<OpenBoard boardId={board._id} />} className="border-0">
              The burndown draws itself from real tasks. Nothing is sampled.
            </EmptyState>
          ) : (
            <Burndown data={d.burndown || []} />
          )}
        </Panel>
        <Panel title="Recent activity">
          <ActivityList boardKey={board.key} openTask={openTask} />
        </Panel>
      </div>

      {!empty && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Workload" note="Per person">
            <Workload rows={d.workload || []} byId={byId} />
          </Panel>
          <Panel title="By column" note={`${d.total ?? 0} tasks`}>
            <Bars data={columns} label="Tasks by column" />
          </Panel>
          <Panel title="By priority">
            <Bars data={priorities} label="Tasks by priority" />
          </Panel>
        </div>
      )}
    </div>
  );
}
