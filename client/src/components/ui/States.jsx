import clsx from 'clsx';
import { Button } from './Button';
import { Illustration } from './Illustration';

export function Skeleton({ className }) {
  return <div className={clsx('rr-skeleton rounded-md bg-hover-2', className)} aria-hidden />;
}

export function SkeletonRows({ rows = 4, className }) {
  return (
    <div className={clsx('flex flex-col gap-2', className)} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-[52px]" />
      ))}
    </div>
  );
}

// Verb-first title, one sentence of why, one action, an optional keyboard hint. `art` picks a drawing from Illustration.
export function EmptyState({ title, children, action, hint, art, className }) {
  return (
    <div className={clsx('flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-3 px-6 py-10 text-center', className)}>
      {art && <Illustration kind={art} className="mb-2" />}
      <p className="font-display text-lg font-medium text-ink">{title}</p>
      {children && <p className="max-w-[44ch] text-sm text-ink-3">{children}</p>}
      {(action || hint) && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
          {action}
          {hint && <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">{hint}</span>}
        </div>
      )}
    </div>
  );
}

export function ErrorState({ message, onRetry, className }) {
  return (
    <div role="alert" className={clsx('flex flex-col items-center gap-2 rounded-xl border border-bad/30 bg-bad-soft px-6 py-8 text-center', className)}>
      <Illustration kind="error" size={72} />
      <p className="font-display text-base font-medium text-ink">{message || 'This could not be loaded.'}</p>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry} className="mt-2">
          Try again
        </Button>
      )}
    </div>
  );
}

const TONES = {
  neutral: 'bg-hover-2 text-ink-2',
  good: 'bg-good-soft text-good',
  bad: 'bg-bad-soft text-bad',
  warn: 'bg-warn-soft text-warn',
  info: 'bg-info-soft text-info',
  accent: 'bg-ink text-on-ink',
  flame: 'bg-flame-soft text-flame-text',
};

export function Pill({ tone = 'neutral', children, className }) {
  return <span className={clsx('inline-flex h-5 items-center rounded-xs px-1.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>{children}</span>;
}
