import { useMemo } from 'react';
import { Cell, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorState, Skeleton } from '../ui/States';
import { errorMessage } from '../../lib/api';
import { EmptyPlot, Meter, Panel, TipBox } from './chartKit';
import { AXIS, AXIS_LINE, dayCount, plural, shortStamp, useChartMotion } from './chartUtils';

export const MIN_FOR_LINES = 5;

function Tip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <TipBox title={`#${p.number} ${p.title}`}>
      <p className="text-muted">
        Took <span className="font-medium text-ink tabular">{dayCount(p.y)}</span>, finished {shortStamp(p.x)}
      </p>
    </TipBox>
  );
}

// One tick per local midnight, thinned to at most six, so no date is printed twice.
function dayTicks(points) {
  if (!points.length) return undefined;
  const DAY = 86400000;
  const first = new Date(Math.min(...points.map((p) => p.x)));
  const start = new Date(first.getFullYear(), first.getMonth(), first.getDate()).getTime();
  const end = Math.max(...points.map((p) => p.x));
  const step = Math.max(1, Math.ceil((end - start) / DAY / 5));
  const out = [];
  for (let t = start; t <= end + DAY; t += step * DAY) out.push(t);
  return out;
}

const lineLabel = (text, fill) => ({ value: text, position: 'right', fill, fontSize: 12, fontWeight: 500 });

export function CycleScatter({ query }) {
  const motion = useChartMotion();
  const { data } = query;
  const points = useMemo(() => (data?.points ?? []).map((p) => ({ x: Date.parse(p.completedAt), y: p.days, number: p.number, title: p.title })), [data]);
  const lines = (data?.measured ?? 0) >= MIN_FOR_LINES;
  const top = Math.max(1, ...points.map((p) => p.y), lines ? data.p95 : 0);

  let body;
  if (query.isLoading) body = <Skeleton className="h-[260px]" />;
  else if (query.isError && !data) body = <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />;
  else if (!points.length) {
    body = (
      <EmptyPlot title="No finished tasks to measure" height={240}>
        Cycle time runs from a card leaving the first column to it reaching Done. Finish a card that was started on this board and its dot lands here.
      </EmptyPlot>
    );
  } else {
    body = (
      <>
        <div className="h-[240px] sm:h-[280px]" role="img" aria-label={`Cycle time of ${points.length} finished tasks.${lines ? ` Half took ${dayCount(data.p50)} or less, 85% took ${dayCount(data.p85)} or less, 95% took ${dayCount(data.p95)} or less.` : ''}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 64, bottom: 0, left: -12 }}>
              <XAxis type="number" dataKey="x" domain={['dataMin - 43200000', 'dataMax + 43200000']} tickFormatter={shortStamp} tick={AXIS} tickLine={false} axisLine={AXIS_LINE} scale="time" ticks={dayTicks(points)} />
              <YAxis type="number" dataKey="y" domain={[0, Math.ceil(top * 1.15)]} tickFormatter={dayCount} tick={AXIS} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
              <Tooltip content={<Tip />} cursor={{ strokeDasharray: '3 3', stroke: 'var(--line-strong)' }} />
              {lines && <ReferenceLine y={data.p50} stroke="var(--muted)" strokeDasharray="4 4" label={lineLabel(`50% ${dayCount(data.p50)}`, 'var(--muted)')} />}
              {lines && <ReferenceLine y={data.p85} stroke="var(--flame)" strokeWidth={1.5} label={lineLabel(`85% ${dayCount(data.p85)}`, 'var(--ink)')} />}
              {lines && data.p95 > data.p85 && <ReferenceLine y={data.p95} stroke="var(--muted)" strokeDasharray="4 4" label={lineLabel(`95% ${dayCount(data.p95)}`, 'var(--muted)')} />}
              <Scatter data={points} {...motion}>
                {points.map((p) => (
                  <Cell key={`${p.number}-${p.x}`} fill={lines && p.y > data.p85 ? 'var(--bad)' : 'var(--ink)'} fillOpacity={0.8} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        {lines ? (
          <p className="mt-3 text-[13px] text-muted">
            85% of finished tasks took {dayCount(data.p85)} or less. A started task older than that is late by the board's own history.
            {data.unmeasured > 0 && ` ${plural(data.unmeasured, 'older task')} without a full history ${data.unmeasured === 1 ? 'is' : 'are'} left out.`}
          </p>
        ) : (
          <div className="mt-3 flex items-center gap-3 text-[13px] text-muted">
            <Meter value={points.length} max={MIN_FOR_LINES} label="Finished tasks measured" className="w-28 shrink-0" />
            <span>The 50/85/95% lines appear after {MIN_FOR_LINES} finished tasks: {points.length}/{MIN_FOR_LINES}</span>
          </div>
        )}
      </>
    );
  }
  return (
    <Panel title="Cycle time" note="How long each finished task took from start to Done. Each dot is one task.">
      {body}
    </Panel>
  );
}

