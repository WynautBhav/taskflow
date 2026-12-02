import { useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { keys } from '../../hooks/useBoards';
import { useOpenBlockers } from './useDeps';

// Card badge: "Blocked by FEST-3" while any blocker is still open. Nothing once they are all done.
export function BlockedChip({ task }) {
  const blocked = task?.blockedBy?.length > 0;
  return blocked ? <Chip task={task} /> : null;
}

function Chip({ task }) {
  const { data: open = [] } = useOpenBlockers(task);
  const key = useQueryClient().getQueryData(keys.board(task.board))?.board?.key ?? '';
  if (!open.length) return null;
  const label = open.length === 1 ? `Blocked by ${key}-${open[0].number}` : `Blocked by ${open.length}`;
  const names = open.map((b) => `${key}-${b.number} ${b.title}`).join(', ');
  return (
    <span
      className="inline-flex h-[22px] items-center gap-1 rounded-md bg-warn-bg px-1.5 text-[12px] font-medium text-warn"
      title={`Waiting on ${names}`}
      aria-label={`Waiting on ${names}`}
    >
      <Lock className="size-3" aria-hidden /> <span className="tabular">{label}</span>
    </span>
  );
}
