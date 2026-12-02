import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import clsx from 'clsx';
import { ErrorState, Skeleton } from '../ui/States';
import { useForecast } from '../../hooks/useFlow';
import { useDebounced } from '../../hooks/useDebounced';
import { errorMessage } from '../../lib/api';
import { Meter, Panel } from './chartKit';
import { longDate, plural } from './chartUtils';

const MODES = [
  ['when', 'When will it be done?'],
  ['howMany', 'How many by then?'],
];
const ROWS = [
  ['p50', 'Even odds', 50],
  ['p85', 'Likely', 85],
  ['p95', 'Almost certain', 95],
];
const linkButton =
  'inline-flex h-8 items-center rounded-[var(--radius)] border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink transition-[background-color,transform] hover:bg-panel active:scale-[0.97]';
const headline = 'font-display text-[clamp(1.35rem,1.1rem+0.9vw,1.75rem)] leading-tight font-semibold';

// Locked: the history is too thin to forecast from. Show how far away it is, never a made-up number.
function Locked({ data, boardId }) {
  const have = Math.min(data.have ?? 0, data.need);
  const days = Math.min(data.days ?? 0, data.needDays);
  return (
    <div className="rounded-lg border border-dashed border-line-strong p-4">
      <p className="font-medium text-ink">
        Forecast unlocks after {data.need} finished tasks across {data.needDays} days: <span className="tabular">{have}/{data.need}</span>
      </p>
      <Meter value={have} max={data.need} label="Finished tasks" className="mt-3" />
      <div className="mt-3 flex items-center gap-3 text-[13px] text-muted">
        <Meter value={days} max={data.needDays} label="Days with a finished task" className="w-24 shrink-0" />
        <span>
          <span className="tabular">{days}/{data.needDays}</span> days with something finished
        </span>
      </div>
      <p className="mt-3 text-[13px] text-muted">The forecast replays your own finishing rhythm 10,000 times. With less history than this it would only be a guess.</p>
      <Link to={'/app/b/' + boardId} className={clsx(linkButton, 'mt-3')}>
        Go to the board
      </Link>
    </div>
  );
}

function Stepper({ value, onChange, min, max, label }) {
  const set = (n) => onChange(Math.min(max, Math.max(min, Number.isFinite(n) ? n : min)));
  const btn =
    'inline-flex size-11 items-center justify-center text-muted transition-[background-color,transform] hover:bg-panel hover:text-ink active:scale-[0.94] disabled:opacity-40 sm:size-9';
  return (
    <div className="inline-flex items-center overflow-hidden rounded-lg border border-line-strong bg-surface">
      <button type="button" className={btn} onClick={() => set(value - 1)} disabled={value <= min} aria-label={'One fewer, ' + label}>
        <Minus className="size-4" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => set(parseInt(e.target.value, 10))}
        aria-label={label}
        className="h-11 w-14 [appearance:textfield] border-x border-line bg-transparent text-center text-[15px] font-medium tabular outline-offset-[-2px] sm:h-9 [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button type="button" className={btn} onClick={() => set(value + 1)} disabled={value >= max} aria-label={'One more, ' + label}>
        <Plus className="size-4" />
      </button>
    </div>
  );
}

// Three bars scaled to the largest: width is days (when) or tasks (how many), so a long tail reads as a long bar.
function Rows({ items }) {
  const top = Math.max(1, ...items.map((i) => i.size));
  return (
    <ul className="mt-4 space-y-3">
      {items.map((i) => (
        <li key={i.key}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="text-muted">
              <span className="font-medium text-ink tabular">{i.pct}%</span> {i.name}
            </span>
            <span className="tabular">
              <span className="font-medium text-ink">{i.value}</span> {i.hint && <span className="text-muted">{i.hint}</span>}
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-panel-2" aria-hidden>
            <div
              className={clsx('h-full w-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)]', i.key === 'p85' ? 'bg-flame' : 'bg-ink/70')}
              style={{ transform: 'scaleX(' + Math.min(1, i.size / top) + ')' }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function WhenResult({ data }) {
  return (
    <div>
      <p className={headline}>
        85% sure it is done by <span className="whitespace-nowrap">{longDate(data.p85)}</span>
      </p>
      <Rows items={ROWS.map(([key, name, pct]) => ({ key, name, pct, value: longDate(data[key]), hint: 'in ' + plural(data.days[key], 'day'), size: data.days[key] }))} />
    </div>
  );
}

function HowManyResult({ data }) {
  return (
    <div>
      <p className={headline}>85% sure at least {plural(data.p85, 'task')} are done</p>
      <Rows items={ROWS.map(([key, name, pct]) => ({ key, name, pct, value: data[key] + ' or more', size: data[key] }))} />
    </div>
  );
}

// The Monte Carlo forecast: pick the tasks left (or the days ahead) and read the answer with its odds.
export function ForecastCard({ boardId, open }) {
  const [mode, setMode] = useState('when');
  const [typed, setTyped] = useState(null); // the person's own number; until then it follows the open tasks
  const [days, setDays] = useState(5);
  const remaining = typed ?? Math.min(500, Math.max(1, open));

  const ask = useDebounced(mode === 'when' ? { remaining } : { days }, 250);
  const query = useForecast(boardId, ask);
  const data = query.data;
  const fresh = data && !data.locked && (mode === 'when' ? data.mode === 'when' : data.mode === 'howMany');

  let body;
  if (query.isLoading) body = <Skeleton className="h-[200px]" />;
  else if (query.isError && !data) body = <ErrorState message={errorMessage(query.error)} onRetry={query.refetch} />;
  else if (data?.locked) body = <Locked data={data} boardId={boardId} />;
  else if (fresh) {
    body = (
      <>
        {mode === 'when' ? <WhenResult data={data} /> : <HowManyResult data={data} />}
        <p className="mt-4 text-[13px] text-muted">
          From {plural(data.basis.finished, 'finished task')} in the last {plural(data.basis.sampleDays, 'day')} ({data.basis.perDay} a day), replayed {data.basis.trials.toLocaleString('en-GB')} times.
        </p>
      </>
    );
  } else body = <Skeleton className="h-[200px]" />;

  return (
    <Panel title="Forecast" note="Replays your own finishing rhythm to say when, with the odds.">
      <div role="group" aria-label="Forecast question" className="mb-4 grid grid-cols-2 gap-0.5 rounded-lg border border-line-strong bg-surface p-0.5">
        {MODES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={clsx('min-h-9 rounded-md px-2 text-[13px] font-medium transition-colors', mode === id ? 'bg-ink text-white' : 'text-muted hover:text-ink')}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px]">
        {mode === 'when' ? (
          <>
            <Stepper value={remaining} onChange={setTyped} min={1} max={500} label="Tasks left" />
            <span className="text-muted">tasks left{typed == null && open > 0 ? ' (the open ones)' : ''}</span>
          </>
        ) : (
          <label className="flex min-w-0 flex-1 items-center gap-3">
            <input
              type="range"
              min={1}
              max={30}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              aria-valuetext={plural(days, 'day')}
              aria-label="Days ahead"
              className="h-11 min-w-0 flex-1 accent-[var(--flame)]"
            />
            <span className="w-16 shrink-0 text-right font-medium tabular">{plural(days, 'day')}</span>
          </label>
        )}
      </div>
      <div aria-live="polite" className={clsx(query.isFetching && fresh && 'opacity-70 transition-opacity')}>
        {body}
      </div>
    </Panel>
  );
}
