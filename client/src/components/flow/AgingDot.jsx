import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { flowKeys, useAging } from '../../hooks/useFlow';
import { replayActive } from '../../lib/replay';
import { ageLabel, agingTone } from './chartUtils';

const TONE = {
  calm: { dot: 'bg-muted/60', text: 'text-muted' },
  watch: { dot: 'bg-warn', text: 'text-warn' },
  late: { dot: 'bg-bad', text: 'text-bad font-medium' },
};

function describe(age, tone, sle) {
  const days = age < 1 ? 'less than a day' : `${Math.floor(age)} ${Math.floor(age) === 1 ? 'day' : 'days'}`;
  if (tone === 'late') return `In progress for ${days}, longer than 85% of finished tasks (${Math.round(sle * 10) / 10} days)`;
  if (tone === 'watch') return `In progress for ${days}, longer than half of finished tasks`;
  return `In progress for ${days}`;
}

// The age-in-progress dot in a card's footer. Shows only for work that has started and is not finished.
export function AgingDot({ task }) {
  const qc = useQueryClient();
  const aging = useAging(task.board);
  const replaying = useSyncExternalStore(replayActive.subscribe, replayActive.get, () => false);

  // When this card changes column (here or from a teammate's live move), its age may have started, stopped or reset.
  const column = useRef(task.column);
  useEffect(() => {
    if (column.current === task.column) return;
    column.current = task.column;
    qc.invalidateQueries({ queryKey: flowKeys.aging(task.board) });
  }, [qc, task.board, task.column]);

  const age = aging.data?.aging?.[task._id];
  if (replaying || task.completedAt || age == null) return null;
  const tone = agingTone(age, aging.data.sle, aging.data.p50);
  const label = describe(age, tone, aging.data.sle);
  return (
    <span role="img" aria-label={label} title={label} className={clsx('inline-flex items-center gap-1 text-[12px] tabular', TONE[tone].text)}>
      <span className={clsx('size-2 rounded-full', TONE[tone].dot)} aria-hidden />
      {ageLabel(age)}
    </span>
  );
}
