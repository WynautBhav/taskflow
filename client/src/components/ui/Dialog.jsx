import * as RD from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import clsx from 'clsx';

// Accessible modal (focus trap, Esc, labelled) on Radix. A bottom sheet on phones, a centred window from sm up.
export function Dialog({ open, onOpenChange, title, description, children, className }) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="rr-overlay fixed inset-0 z-40 bg-overlay" />
        <RD.Content
          className={clsx(
            'rr-dialog fixed z-50 flex outline-none max-h-[92svh] flex-col overflow-hidden bg-surface-4 text-ink shadow-window',
            'inset-x-0 bottom-0 rounded-t-xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[min(480px,calc(100vw-32px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl',
            className,
          )}
        >
          <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-3 sm:hidden" aria-hidden />
          <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 sm:pt-5">
            <div>
              <RD.Title className="font-display text-xl font-semibold">{title}</RD.Title>
              {description ? (
                <RD.Description className="mt-1 text-sm text-ink-3">{description}</RD.Description>
              ) : (
                <RD.Description className="sr-only">{title}</RD.Description>
              )}
            </div>
            <RD.Close
              className="-mr-1.5 inline-flex size-9 items-center justify-center rounded-md text-ink-3 transition-colors [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink pointer-coarse:size-11"
              aria-label="Close"
            >
              <X className="size-4" />
            </RD.Close>
          </div>
          <div className="overflow-y-auto px-5 pb-5">{children}</div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
