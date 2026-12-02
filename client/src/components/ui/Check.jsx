import * as RC from '@radix-ui/react-checkbox';
import { Check as CheckIcon } from 'lucide-react';
import clsx from 'clsx';

export function Checkbox({ checked, onCheckedChange, label, size = 'md', className, disabled }) {
  return (
    <RC.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className={clsx(
        'rr-check inline-flex shrink-0 items-center justify-center rounded-[5px] border border-line-3 bg-surface-3 disabled:opacity-50',
        '[@media(hover:hover)]:hover:border-ink-3 data-[state=checked]:border-flame data-[state=checked]:bg-flame',
        size === 'lg' ? 'size-8' : 'size-[18px]',
        className,
      )}
    >
      <RC.Indicator className="inline-flex">
        <CheckIcon className={clsx('text-flame-ink', size === 'lg' ? 'size-5' : 'size-3')} strokeWidth={3.2} />
      </RC.Indicator>
    </RC.Root>
  );
}
