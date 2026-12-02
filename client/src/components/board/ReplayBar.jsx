import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { useTasks } from '../../hooks/useBoards';
import { useTransitions } from '../../hooks/useFlow';
import { ledgerCoverage, setReplayActive } from '../../lib/replay';

const DAY = 86400000;
const dateFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

// Says where the replayed stages come from: the flow ledger (exact) or, for tasks older than it, an estimate.
function Provenance() {
  const { boardId } = useParams();
  const ledger = useTransitions(boardId);
  const tasks = useTasks(boardId);
  if (ledger.isLoading || tasks.isLoading) return 'loading the history';
  if (!ledger.data || !tasks.data) return 'stages before Done are estimated';
  const { estimated } = ledgerCoverage(tasks.data, ledger.data);
  if (estimated === 0) return 'every stage is exact, from the flow ledger';
  return 'exact from the flow ledger; ' + estimated + ' older ' + (estimated === 1 ? 'task is' : 'tasks are') + ' estimated';
}

// The floating control for board replay: play or scrub through the board's history, then go back to live.
export function ReplayBar({ range, at, playing, shipped, total, onSeek, onToggle, onExit }) {
  const day = Math.floor((at - range.from) / DAY) + 1;
  const days = Math.max(1, Math.ceil((range.to - range.from) / DAY));
  const ended = at >= range.to;
  const when = new Date(at);
  // Tell the rest of the board a replay is on screen (cards hide their live aging dots meanwhile).
  useEffect(() => {
    setReplayActive(true);
    return () => setReplayActive(false);
  }, []);
  return (
    <div
      role="region"
      aria-label="Board replay"
      className="tf-palette fixed bottom-4 left-1/2 z-30 w-[min(720px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl bg-ink px-3 py-3 text-white shadow-[0_30px_70px_-25px_rgba(23,22,26,0.7)] sm:px-4"
      data-state="open"
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-flame text-white transition-transform hover:bg-flame-hover active:scale-95"
          aria-label={playing ? 'Pause replay' : ended ? 'Replay again' : 'Play replay'}
        >
          {playing ? <Pause className="size-5" /> : ended ? <RotateCcw className="size-5" /> : <Play className="size-5 translate-x-px" />}
        </button>
        <div className="w-[118px] shrink-0 sm:w-[150px]">
          <p className="font-display text-[18px] leading-tight font-semibold tabular sm:text-[22px]">{dateFmt.format(when)}</p>
          <p className="text-[12px] text-white/60 tabular">
            Day {Math.min(day, days)} of {days} · {timeFmt.format(when)}
          </p>
        </div>
        <div className="min-w-0 flex-1">
          <input
            type="range"
            min={range.from}
            max={range.to}
            step={(range.to - range.from) / 1000}
            value={at}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Replay position"
            aria-valuetext={`${dateFmt.format(when)}, ${shipped} of ${total} shipped`}
            className="w-full accent-[var(--flame)]"
          />
          <p className="mt-0.5 hidden text-[12px] text-white/60 sm:block">
            <span className="font-medium text-white tabular">{shipped}</span> of <span className="tabular">{total}</span> shipped by then · <Provenance />
          </p>
        </div>
        <button
          type="button"
          onClick={onExit}
          aria-label="Back to live"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-white/80 hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" /> <span className="hidden sm:inline">Back to live</span>
        </button>
      </div>
    </div>
  );
}
