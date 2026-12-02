import { CommandPalette } from '../palette/CommandPalette';
import { BlockedMoveWatch } from '../deps/BlockedMoveWatch';
import { DependencyGraphDialog } from '../deps/DependencyGraph';

// Mounted by the board layout. Ctrl+K and the "New task" button open it. It is the command palette:
// search tasks, run actions, jump to a board or page, and "create" mode is the old one-line quick add.
// Opened from a column's "+", it goes straight to create mode in that column.
// The two small watchers ride along because they must live wherever the board is open.
export function QuickAdd({ open, onOpenChange, columnId }) {
  return (
    <>
      <CommandPalette open={open} onOpenChange={onOpenChange} columnId={columnId} />
      <BlockedMoveWatch />
      <DependencyGraphDialog />
    </>
  );
}
