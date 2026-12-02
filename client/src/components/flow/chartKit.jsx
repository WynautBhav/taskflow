import clsx from 'clsx';

// Shared pieces of the flow charts: the panel frame, the progress meter, the empty plot, the tooltip shell.
export function Panel({ title, note, action, children, className, ...rest }) {
  return (
    <section className={clsx('min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5', className)} {...rest}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {note && <p className="mt-0.5 max-w-prose text-[13px] text-muted">{note}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

// A row of equal segments, filled up to `value`. Honest progress toward a threshold, no animation needed.
export function Meter({ value, max, label, className }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} className={clsx('flex gap-1', className)}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={clsx('h-2 flex-1 rounded-[3px]', i < value ? 'bg-flame' : 'bg-panel-2')} />
      ))}
    </div>
  );
}

// The empty plot: faint gridlines and one honest message, never sample data.
export function EmptyPlot({ height = 260, title, children, action }) {
  return (
    <div
      className="relative flex items-center justify-center overflow-hidden rounded-lg border border-dashed border-line-strong px-5"
      style={{ height, backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0, transparent 51px, var(--line) 51px, var(--line) 52px)' }}
    >
      <div className="max-w-[34ch] rounded-lg bg-surface/95 px-4 py-3 text-center">
        <p className="font-medium text-ink">{title}</p>
        {children && <p className="mt-1 text-[13px] text-muted">{children}</p>}
        {action && <div className="mt-3 flex justify-center">{action}</div>}
      </div>
    </div>
  );
}

// Tooltip shell shared by both charts.
export function TipBox({ title, children }) {
  return (
    <div className="max-w-[260px] rounded-lg border border-line bg-sheet px-3 py-2 text-[12px] shadow-[var(--shadow-pop)]">
      {title && <p className="mb-1 font-medium text-ink">{title}</p>}
      {children}
    </div>
  );
}
