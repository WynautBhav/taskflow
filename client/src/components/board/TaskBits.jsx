import clsx from 'clsx';
import { PRIORITY, labelHue } from '../../lib/format';

// Signal bars (Linear): urgent fills all four in red, low shows one. The glyph is the only priority signal on a card.
export function PriorityIcon({ priority = 'medium', className }) {
  const p = PRIORITY[priority] || PRIORITY.medium;
  return (
    <svg viewBox="0 0 16 16" className={clsx('size-3.5 shrink-0', className)} role="img" aria-label={`${p.label} priority`}>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={1 + i * 3.8} y={11 - i * 3} width="2.6" height={4 + i * 3} rx="1" fill={i < p.bars ? p.color : 'var(--line-3)'} />
      ))}
    </svg>
  );
}

// 11px chip: 15% fill and same-hue text. The hue is a hash of the label, so "design" is always the same colour.
export function LabelChip({ label, className }) {
  return (
    <span className={clsx('hue-chip inline-flex h-[18px] items-center rounded-xs px-1.5 text-2xs font-medium', className)} style={{ '--h': labelHue(label) }}>
      {label}
    </span>
  );
}
