import { useEffect, useState } from 'react';
import { useMatch } from 'react-router-dom';
import { CommandPalette } from './CommandPalette';

// Ctrl/Cmd+K on pages that are not a board (Home, My tasks, Admin...). On a board the board layout
// already owns the shortcut, so this stays out of the way there. Mount once inside AppShell.
export function GlobalPalette() {
  const onBoard = !!useMatch('/app/b/:boardId/*');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (onBoard) return undefined;
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBoard]);

  if (onBoard) return null;
  return <CommandPalette open={open} onOpenChange={setOpen} />;
}
