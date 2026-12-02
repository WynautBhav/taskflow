import { useMemo, useRef, useState } from 'react';
import { AtSign } from 'lucide-react';
import clsx from 'clsx';
import { Avatar } from '../ui/Avatar';
import { MENTION_SPLIT, membersForHandle, mentionHandle, mentionQueryAt } from '../../lib/mentions';

// Comment textarea with an @mention picker. Typing "@" (or pressing the @ button) lists board members;
// arrows move, Enter or Tab picks, Esc closes. The picked person's handle is inserted, which the server notifies.
export function MentionTextarea({ id, value, onChange, onSubmit, members, placeholder, maxLength = 2000, className }) {
  const ref = useRef(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);

  const at = mentionQueryAt(value, caret);
  const options = useMemo(() => {
    if (!at) return [];
    const q = at.query.toLowerCase();
    return members
      .filter((m) => !q || m.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || mentionHandle(m, members).startsWith(q))
      .slice(0, 6);
  }, [at, members]);
  const open = !!at && !closed && options.length > 0;

  const track = (el) => setCaret(el.selectionStart ?? el.value.length);

  const pick = (m) => {
    const handle = `@${mentionHandle(m, members)} `;
    const next = value.slice(0, at.start) + handle + value.slice(caret);
    const pos = at.start + handle.length;
    onChange(next);
    setClosed(false);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos, pos);
      setCaret(pos);
    });
  };

  const startMention = () => {
    const el = ref.current;
    const pos = el ? el.selectionStart : value.length;
    const before = value.slice(0, pos);
    const insert = (before && !/\s$/.test(before) ? ' ' : '') + '@';
    const next = before + insert + value.slice(pos);
    onChange(next);
    setClosed(false);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos + insert.length, pos + insert.length);
      setCaret(pos + insert.length);
    });
  };

  return (
    <div className="relative flex-1">
      {open && (
        <ul
          role="listbox"
          aria-label="Mention someone"
          className="absolute bottom-full left-0 z-20 mb-2 w-64 overflow-hidden rounded-lg bg-surface-2 p-1 shadow-[0_0_0_1px_var(--line-2),0_12px_32px_rgb(0_0_0/0.35)]"
        >
          {options.map((m, i) => (
            <li key={m._id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(m)}
                onMouseEnter={() => setActive(i)}
                className={clsx('flex h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm', i === active ? 'bg-hover-2' : '')}
              >
                <Avatar user={m} size={22} />
                <span className="min-w-0 flex-1 truncate">{m.name}</span>
                <span className="font-mono text-2xs text-ink-3">@{mentionHandle(m, members)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-1">
        <textarea
          id={id}
          ref={ref}
          value={value}
          rows={2}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-autocomplete="list"
          aria-expanded={open}
          onChange={(e) => { onChange(e.target.value); track(e.target); setClosed(false); setActive(0); }}
          onSelect={(e) => track(e.target)}
          onClick={(e) => track(e.target)}
          onKeyDown={(e) => {
            if (open) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % options.length); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + options.length) % options.length); return; }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[Math.min(active, options.length - 1)]); return; }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setClosed(true); return; }
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSubmit?.(e);
          }}
          className={className}
        />
        <button
          type="button"
          onClick={startMention}
          aria-label="Mention someone"
          className="mb-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink pointer-coarse:size-11"
        >
          <AtSign className="size-4" />
        </button>
      </div>
    </div>
  );
}

// Comment text with real mentions highlighted. Hovering a mention shows who it reached.
export function CommentBody({ body, members }) {
  return body.split(MENTION_SPLIT).map((part, i) => {
    if (!part.startsWith('@')) return part;
    const who = membersForHandle(part.slice(1), members);
    if (!who.length) return part;
    return (
      <span key={i} title={who.map((m) => m.name).join(', ')} className="rounded-xs bg-info-soft px-0.5 font-medium text-info">
        {part}
      </span>
    );
  });
}
