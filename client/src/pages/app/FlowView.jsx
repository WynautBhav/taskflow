import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import { useBoardCtx } from '../../components/board/BoardLayout';
import { AgingList } from '../../components/flow/AgingList';
import { CfdChart } from '../../components/flow/CfdChart';
import { CycleScatter } from '../../components/flow/CycleScatter';
import { ForecastCard } from '../../components/flow/ForecastCard';
import { Button } from '../../components/ui/Button';
import { invalidateFlow, useAging, useCfd, useCycleTime, useRefreshOnChange } from '../../hooks/useFlow';

// How the work moves: where it piles up (cumulative flow), how long it takes (cycle time), what is getting old
// (aging) and when the rest will be done (forecast). Everything is read from the board's own history.
export default function FlowView() {
  const { board, tasks, openTask } = useBoardCtx();
  const qc = useQueryClient();
  const [days, setDays] = useState(30);
  const cfd = useCfd(board._id, days);
  const cycle = useCycleTime(board._id);
  const aging = useAging(board._id);

  const list = tasks.data;
  const open = list ? list.filter((t) => !t.completedAt).length : 0;
  // Changes exactly when a card is made, moved or removed, here or by a teammate.
  const signature = useMemo(() => (list ? list.map((t) => t._id + ':' + t.column).join('|') : null), [list]);
  useRefreshOnChange(board._id, signature);

  const status = cfd.data?.xCache;
  return (
    <div className="px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[clamp(1.25rem,1.1rem+0.6vw,1.6rem)] font-semibold">Flow</h2>
          <p className="mt-1 max-w-prose text-[14px] text-muted">How work moves through this board, from every move it has recorded.</p>
        </div>
        <div className="flex items-center gap-2">
          {status && (
            <span className={clsx('inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap', status === 'HIT' ? 'bg-flame-soft text-ink' : 'bg-panel-2 text-muted')} title="Served from the server's cache (HIT) or worked out fresh (MISS)">
              Cache {status}
            </span>
          )}
          <Button size="sm" variant="ghost" onClick={() => invalidateFlow(qc, board._id)} aria-label="Reload the figures">
            <RefreshCw className={clsx('size-3.5', (cfd.isFetching || cycle.isFetching) && 'animate-spin')} /> Reload
          </Button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
        <div className="lg:col-start-2 lg:row-start-1">
          <ForecastCard boardId={board._id} open={open} />
        </div>
        <div className="lg:col-start-1 lg:row-start-1">
          <CfdChart query={cfd} days={days} onDays={setDays} columns={board.columns} boardId={board._id} />
        </div>
        <div className="lg:col-start-1 lg:row-start-2">
          <CycleScatter query={cycle} />
        </div>
        <div className="lg:col-start-2 lg:row-start-2">
          <AgingList query={aging} tasks={list} board={board} onOpen={openTask} />
        </div>
      </div>
    </div>
  );
}
