import clsx from 'clsx';
import { initials } from '../../lib/format';

// Each person keeps a stable tint of their own hue (identity, not data). Lightness is fixed per theme.
export function Avatar({ user, size = 28, className, ring = false }) {
  const hue = user?.hue ?? 140;
  return (
    <span
      className={clsx('hue-avatar inline-flex shrink-0 items-center justify-center rounded-full font-medium select-none', ring && 'ring-2 ring-canvas', className)}
      style={{ '--h': hue, width: size, height: size, fontSize: Math.max(9, size * 0.38) }}
      aria-hidden
    >
      {initials(user?.name || '?')}
    </span>
  );
}

// Overlap closes on hover (8px to 0) where hover exists.
export function AvatarStack({ users = [], size = 26, max = 4, ringClass }) {
  const shown = users.slice(0, max);
  return (
    <span className="group/stack inline-flex items-center">
      {shown.map((u, i) => (
        <Avatar key={u?._id || i} user={u} size={size} ring className={clsx(i && '-ml-2 transition-[margin] duration-150 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover/stack:ml-0.5', ringClass)} />
      ))}
      {users.length > max && <span className="ml-1.5 font-mono text-xs text-ink-3">+{users.length - max}</span>}
    </span>
  );
}
