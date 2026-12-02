import { forwardRef, useId } from 'react';
import clsx from 'clsx';

const control =
  'w-full rounded-md bg-surface-3 px-3 text-base text-ink shadow-[0_0_0_1px_var(--line-2)] transition-[box-shadow,background-color] duration-150 ease-[var(--ease-hover)] [@media(hover:hover)]:hover:shadow-[0_0_0_1px_var(--line-3)] focus:outline-none focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] disabled:opacity-55 aria-[invalid=true]:shadow-[0_0_0_1px_var(--bad)] aria-[invalid=true]:focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--bad)]';

// Label + control + hint + error, wired with aria-describedby. Errors sit under the field, never in a page banner.
export function Field({ label, hint, error, children, className }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink-2">
          {label}
        </label>
      )}
      {children({ id, 'aria-describedby': [hintId, errId].filter(Boolean).join(' ') || undefined, 'aria-invalid': error ? true : undefined })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

// 16px type on touch screens so iOS does not zoom the page on focus.
export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={clsx(control, 'h-10 max-sm:text-[16px]', className)} {...props} />;
});

export const Textarea = forwardRef(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={clsx(control, 'min-h-20 py-2 max-sm:text-[16px]', className)} {...props} />;
});

export const NativeSelect = forwardRef(function NativeSelect({ className, children, ...props }, ref) {
  return (
    <select ref={ref} className={clsx(control, 'h-10 pr-8 max-sm:text-[16px]', className)} {...props}>
      {children}
    </select>
  );
});
