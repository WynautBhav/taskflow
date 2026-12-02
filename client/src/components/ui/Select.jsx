import * as RS from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import clsx from 'clsx';

// Radix select styled to the app: keyboard, typeahead and screen-reader support built in.
export function Select({ value, onValueChange, options, placeholder = 'Choose', label, className, size = 'md' }) {
  return (
    <RS.Root value={value} onValueChange={onValueChange}>
      <RS.Trigger
        aria-label={label}
        className={clsx(
          'inline-flex items-center justify-between gap-2 rounded-md bg-surface-3 px-3 text-ink shadow-[0_0_0_1px_var(--line-2)] transition-[box-shadow] duration-150 focus:outline-none',
          '[@media(hover:hover)]:hover:shadow-[0_0_0_1px_var(--line-3)] focus-visible:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] data-[placeholder]:text-ink-3',
          size === 'sm' ? 'h-8 text-sm' : 'h-10 text-base',
          className,
        )}
      >
        <RS.Value placeholder={placeholder} />
        <RS.Icon>
          <ChevronDown className="size-4 text-ink-3" />
        </RS.Icon>
      </RS.Trigger>
      <RS.Portal>
        <RS.Content position="popper" sideOffset={4} className="rr-pop z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg bg-surface-4 p-1 shadow-pop">
          <RS.Viewport>
            {options.map((o) => (
              <RS.Item
                key={o.value}
                value={o.value}
                className="relative flex h-8 cursor-pointer items-center rounded-md pr-8 pl-2.5 text-sm text-ink outline-none select-none data-[highlighted]:bg-hover-2 pointer-coarse:h-11"
              >
                <RS.ItemText>{o.label}</RS.ItemText>
                <RS.ItemIndicator className="absolute right-2">
                  <Check className="size-4 text-flame-text" />
                </RS.ItemIndicator>
              </RS.Item>
            ))}
          </RS.Viewport>
        </RS.Content>
      </RS.Portal>
    </RS.Root>
  );
}
