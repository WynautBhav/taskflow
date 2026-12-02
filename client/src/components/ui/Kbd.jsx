import clsx from 'clsx';

// A keycap. Pass the key as text; "mod" shows the platform's modifier.
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
export const MOD = isMac ? '⌘' : 'Ctrl';

export function Kbd({ children, className }) {
  return <kbd className={clsx('inline-flex h-5 min-w-5 items-center justify-center px-1 font-mono text-2xs', className)}>{children === 'mod' ? MOD : children}</kbd>;
}
