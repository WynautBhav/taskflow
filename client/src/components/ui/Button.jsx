import { forwardRef } from 'react';
import clsx from 'clsx';
import { cva } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';

// Press feedback is a 0.97 scale on pointer-down. Hover colour only where hover exists.
export const buttonStyles = cva(
  [
    'inline-flex items-center justify-center gap-2 rounded-md font-medium select-none whitespace-nowrap',
    'transition-[background-color,box-shadow,transform,opacity,color] duration-150 ease-[var(--ease-hover)]',
    'active:scale-[0.97] active:duration-100 disabled:active:scale-100',
  ],
  {
    variants: {
      variant: {
        // Disabled solid buttons go flat and quiet (a faded slab of ink reads as a bug); a loading button keeps its colour.
        primary: 'bg-ink text-on-ink shadow-btn [@media(hover:hover)]:hover:bg-ink-2 [&:disabled:not([aria-busy])]:bg-hover-2 [&:disabled:not([aria-busy])]:text-ink-3 [&:disabled:not([aria-busy])]:shadow-none',
        ink: 'bg-ink text-on-ink shadow-btn [@media(hover:hover)]:hover:bg-ink-2 [&:disabled:not([aria-busy])]:bg-hover-2 [&:disabled:not([aria-busy])]:text-ink-3 [&:disabled:not([aria-busy])]:shadow-none',
        flame: 'bg-flame text-flame-ink shadow-btn-flame [@media(hover:hover)]:hover:bg-flame-hover [&:disabled:not([aria-busy])]:bg-hover-2 [&:disabled:not([aria-busy])]:text-ink-3 [&:disabled:not([aria-busy])]:shadow-none',
        secondary: 'bg-surface-3 text-ink shadow-card [@media(hover:hover)]:hover:bg-surface-4 [@media(hover:hover)]:hover:shadow-card-hover disabled:opacity-50',
        ghost: 'bg-transparent text-ink-2 [@media(hover:hover)]:hover:bg-hover [@media(hover:hover)]:hover:text-ink disabled:opacity-50',
        danger: 'bg-bad text-flame-ink shadow-btn-flame [@media(hover:hover)]:hover:brightness-110 disabled:opacity-50',
      },
      size: {
        sm: 'h-8 px-3 text-sm pointer-coarse:min-h-11',
        md: 'h-9 px-3.5 text-sm pointer-coarse:min-h-11',
        lg: 'h-11 px-5 text-base',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled, className, children, type = 'button', ...props },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={clsx(buttonStyles({ variant, size }), className)} {...props}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function IconButton({ label, className, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'inline-flex size-9 items-center justify-center rounded-md text-ink-3 transition-[background-color,color,transform] duration-150 ease-[var(--ease-hover)] active:scale-95 pointer-coarse:size-11',
        '[@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
