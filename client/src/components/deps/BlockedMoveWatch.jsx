import { useEffect, useRef } from 'react';
import { useMatch } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { keys, useBoard, useTaskActions } from '../../hooks/useBoards';
import { useLive } from '../../stores/liveStore';
import { openBlockersOf } from './useDeps';

// Warns when YOU move a blocked card forward (a drag, the keyboard, the palette or the drawer all end up
// in the same cached list, so one watcher covers them all). A teammate's move is not warned about here:
// it shows up flashing, and they already saw the warning. The warning offers "Move back".
export function BlockedMoveWatch() {
  const boardId = useMatch('/app/b/:boardId/*')?.params.boardId;
  const board = useBoard(boardId).data?.board;
  const qc = useQueryClient();
  const { move } = useTaskActions(boardId);
  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });
  const key = boardId ? keys.tasks(boardId) : null;

  useEffect(() => {
    if (!key || !board) return undefined;
    const index = new Map(board.columns.map((c, i) => [c._id, i]));
    let before = null;
    const snapshot = (list) => new Map(list.map((t) => [t._id, { column: t.column, order: t.order }]));
    const check = () => {
      const list = qc.getQueryData(key);
      if (!list) return;
      const prev = before;
      before = snapshot(list);
      if (!prev) return;
      const moved = list.filter((t) => {
        const was = prev.get(t._id);
        return was && was.column !== t.column && (index.get(t.column) ?? 0) > (index.get(was.column) ?? 0) && openBlockersOf(t, list).length > 0;
      });
      if (!moved.length) return;
      // Live updates upsert the card first and mark it as a teammate's move a moment later.
      setTimeout(() => {
        const flashes = useLive.getState().flashes;
        for (const t of moved) {
          if (Date.now() - (flashes[t._id] ?? 0) < 1500) continue;
          const was = prev.get(t._id);
          const open = openBlockersOf(t, qc.getQueryData(key) || list);
          const names = open.map((b) => `${board.key}-${b.number}`).join(', ');
          toast.warning(`${board.key}-${t.number} is still blocked by ${names}`, {
            description: 'It moved anyway. Finish the blocker first, or move it back.',
            duration: 8000,
            action: { label: 'Move back', onClick: () => moveRef.current.mutate({ id: t._id, column: was.column, order: was.order }) },
          });
        }
      }, 0);
    };
    check();
    const unsubscribe = qc.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.query.queryHash === JSON.stringify(key)) check();
    });
    return unsubscribe;
  }, [qc, key, board]);

  return null;
}
