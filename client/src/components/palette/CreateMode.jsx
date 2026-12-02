import { useEffect, useMemo, useRef, useState } from 'react';
import * as PO from '@radix-ui/react-popover';
import { AtSign, CalendarDays, Check, CornerDownLeft, Flag, Hash, X } from 'lucide-react';
import { toast } from 'sonner';
import { useTaskActions } from '../../hooks/useBoards';
import { useLive } from '../../stores/liveStore';
import { quickParse } from '../../lib/quickParse';
import { mentionHandle } from '../../lib/mentions';
import { Avatar } from '../ui/Avatar';
import { Select } from '../ui/Select';
import { PRIORITY, firstName, labelHue, relativeDay } from '../../lib/format';
import { PriorityIcon } from '../board/TaskBits';

const EXAMPLES = [
  'Fix login redirect @kabir fri !high #backend',
  'Poster for opening night @meera tomorrow #design',
  'Load test the ticket API @ishita in 3 days !urgent',
];
const TOKEN_STYLE = {
  person: 'bg-[#e4ecff] text-[#22408f]',
  label: 'bg-[#eee6ff] text-[#5530a8]',
  priority: 'bg-flame-soft text-[#b33a0c]',
  due: 'bg-good-bg text-good',
};

// Renders the typed text with recognised tokens painted behind it (the input itself is transparent text).
function Highlight({ text, tokens }) {
  const parts = [];
  let at = 0;
  tokens
    .slice()
    .sort((a, b) => a.start - b.start)
    .forEach((t, i) => {
      if (t.start > at) parts.push(<span key={`p${i}`}>{text.slice(at, t.start)}</span>);
      parts.push(
        <span key={`t${i}`} className={`rounded-[5px] ${TOKEN_STYLE[t.type]}`}>
          {text.slice(t.start, t.end)}
        </span>,
      );
      at = t.end;
    });
  if (at < text.length) parts.push(<span key="end">{text.slice(at)}</span>);
  return parts;
}

// A hint in the footer that opens a small picker and writes the matching token into the line.
function HintPop({ icon: Icon, label, ariaLabel, children }) {
  const [open, setOpen] = useState(false);
  return (
    <PO.Root open={open} onOpenChange={setOpen}>
      <PO.Trigger
        type="button"
        aria-label={ariaLabel}
        className="inline-flex h-7 items-center gap-1 rounded-md px-2 transition-colors [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink focus-visible:outline-2 focus-visible:outline-flame data-[state=open]:bg-hover-2 data-[state=open]:text-ink pointer-coarse:h-11"
      >
        <Icon className="size-3.5" /> {label}
      </PO.Trigger>
      <PO.Portal>
        <PO.Content side="top" align="start" sideOffset={6} onCloseAutoFocus={(e) => e.preventDefault()} className="rr-pop z-[60] w-60 rounded-xl bg-surface-4 p-1 text-sm text-ink shadow-pop">
          {children(() => setOpen(false))}
        </PO.Content>
      </PO.Portal>
    </PO.Root>
  );
}

function ChipX({ label, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="inline-flex size-5 items-center justify-center rounded-full opacity-70 transition-opacity [@media(hover:hover)]:hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-current pointer-coarse:size-8">
      <X className="size-3" />
    </button>
  );
}

const ROW = 'flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors [@media(hover:hover)]:hover:bg-hover-2 focus-visible:bg-hover-2 focus-visible:outline-none pointer-coarse:h-11';
const PRIORITY_OPTIONS = [['urgent', '!urgent'], ['high', '!high'], ['medium', '!med'], ['low', '!low']];
const pad = (n) => String(n).padStart(2, '0');

// The palette's "create" mode: one line becomes a task (@person #label !priority and a due day are understood).
export function CreateMode({ board, members, columnId, initialText = '', onClose }) {
  const { create } = useTaskActions(board._id);
  const [text, setText] = useState(initialText);
  // New work lands in "To do" when the board has one, otherwise the first open column.
  const firstOpen = (board.columns.find((c) => /^to ?do$/i.test(c.name)) || board.columns.find((c) => !c.isDone))?._id;
  const [column, setColumn] = useState(columnId || firstOpen);
  const [example] = useState(() => Math.floor(Math.random() * EXAMPLES.length));
  const inputRef = useRef(null);
  const layerRef = useRef(null);
  const parsed = useMemo(() => quickParse(text, members), [text, members]);

  // Edit the line from the chips and the footer pickers, so nothing has to be typed by hand.
  const focusEnd = () =>
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  const without = (base, toks) =>
    toks
      .slice()
      .sort((a, b) => b.start - a.start)
      .reduce((t, tok) => t.slice(0, tok.start) + t.slice(tok.end), base)
      .replace(/\s{2,}/g, ' ')
      .trim();
  const removeTokens = (pred) => { setText((t) => { const toks = quickParse(t, members).tokens.filter(pred); return toks.length ? without(t, toks) + ' ' : t; }); focusEnd(); };
  const addToken = (token, replaceType) => {
    setText((t) => {
      const base = replaceType ? without(t, quickParse(t, members).tokens.filter((x) => x.type === replaceType)) : t.trimEnd();
      return `${base ? `${base} ` : ''}${token} `;
    });
    focusEnd();
  };
  const [labelDraft, setLabelDraft] = useState('');
  // Put the caret at the end of any text carried over from the search box.
  useEffect(() => {
    const el = inputRef.current;
    if (el) el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const submit = (keepOpen) => {
    if (parsed.title.length < 2) return;
    const body = {
      title: parsed.title,
      column,
      assignees: parsed.assignees,
      labels: parsed.labels,
      ...(parsed.priority ? { priority: parsed.priority } : {}),
      ...(parsed.due ? { due: parsed.due.toISOString() } : {}),
    };
    create.mutate(body, {
      onSuccess: (task) => {
        useLive.getState().flash(task._id);
        toast.success(`${board.key}-${task.number} created`, { description: task.title });
        if (keepOpen) {
          setText('');
          inputRef.current?.focus();
        } else onClose();
      },
    });
  };

  const assignees = parsed.assignees.map((id) => members.find((m) => m._id === id)).filter(Boolean);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <div className="relative px-5 pt-5">
        <div
          ref={layerRef}
          aria-hidden
          className="pointer-events-none absolute inset-x-5 top-5 overflow-hidden text-[22px] leading-[44px] whitespace-pre text-ink"
        >
          <Highlight text={text} tokens={parsed.tokens} />
        </div>
        <label htmlFor="quick-input" className="sr-only">
          Task
        </label>
        <input
          id="quick-input"
          ref={inputRef}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          onScroll={(e) => layerRef.current && (layerRef.current.scrollLeft = e.target.scrollLeft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.shiftKey) {
              e.preventDefault();
              submit(true);
            }
          }}
          placeholder={EXAMPLES[example]}
          className="relative h-11 w-full bg-transparent text-[22px] leading-[44px] text-transparent caret-flame outline-none placeholder:text-muted/60"
        />
      </div>

      <div className="flex min-h-[52px] flex-wrap items-center gap-2 px-5 pt-3 pb-4" aria-live="polite">
        {parsed.title ? (
          <span className="mr-1 max-w-full truncate text-[14px] text-ink-2">
            <span className="text-muted">Title</span> {parsed.title}
          </span>
        ) : (
          <span className="text-[14px] text-muted">Type a task. Everything after it is optional.</span>
        )}
        {assignees.map((m) => (
          <span key={m._id} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#e4ecff] pr-1 pl-1 text-[13px] font-medium text-[#22408f]">
            <Avatar user={m} size={20} /> {firstName(m.name)}
            <ChipX label={`Remove ${m.name}`} onClick={() => removeTokens((t) => t.type === 'person' && t.value._id === m._id)} />
          </span>
        ))}
        {parsed.due && (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-good-bg px-2.5 text-[13px] font-medium text-good">
            <CalendarDays className="size-3.5" /> {relativeDay(parsed.due)}
            <ChipX label="Remove due date" onClick={() => removeTokens((t) => t.type === 'due')} />
          </span>
        )}
        {parsed.priority && (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-flame-soft px-2.5 text-[13px] font-medium text-[#b33a0c]">
            <PriorityIcon priority={parsed.priority} /> {PRIORITY[parsed.priority].label}
            <ChipX label="Remove priority" onClick={() => removeTokens((t) => t.type === 'priority')} />
          </span>
        )}
        {parsed.labels.map((l) => (
          <span
            key={l}
            className="inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-medium"
            style={{ background: `hsl(${labelHue(l)} 70% 93%)`, color: `hsl(${labelHue(l)} 45% 32%)` }}
          >
            #{l}
            <ChipX label={`Remove label ${l}`} onClick={() => removeTokens((t) => t.type === 'label' && t.value === l)} />
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-bg px-5 py-3">
        <div className="-ml-2 flex flex-wrap items-center gap-x-1 gap-y-1 text-[12px] text-muted">
          <HintPop icon={AtSign} label="person" ariaLabel="Assign someone">
            {() => (
              <ul aria-label="Assign someone">
                {members.filter((m) => m.role !== 'viewer').map((m) => {
                  const on = parsed.assignees.includes(m._id);
                  return (
                    <li key={m._id}>
                      <button type="button" className={ROW} aria-pressed={on} onClick={() => (on ? removeTokens((t) => t.type === 'person' && t.value._id === m._id) : addToken(`@${mentionHandle(m, members)}`))}>
                        <Avatar user={m} size={22} />
                        <span className="min-w-0 flex-1 truncate">{m.name}</span>
                        {on && <Check className="size-4 text-flame" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </HintPop>
          <HintPop icon={Hash} label="label" ariaLabel="Add a label">
            {(close) => (
              <div className="p-1">
                <input
                  autoFocus
                  value={labelDraft}
                  maxLength={24}
                  placeholder="Label, then Enter"
                  aria-label="Label"
                  onChange={(e) => setLabelDraft(e.target.value.replace(/[^\p{L}\d-]/gu, ''))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (!labelDraft) return;
                    addToken(`#${labelDraft.toLowerCase()}`);
                    setLabelDraft('');
                    close();
                  }}
                  className="h-9 w-full rounded-md bg-surface-3 px-2 text-sm outline-none focus:shadow-[0_0_0_2px_var(--flame)] max-sm:text-[16px]"
                />
              </div>
            )}
          </HintPop>
          <HintPop icon={Flag} label="priority" ariaLabel="Set priority">
            {(close) => (
              <ul aria-label="Priority">
                {PRIORITY_OPTIONS.map(([p, token]) => (
                  <li key={p}>
                    <button type="button" className={ROW} aria-pressed={parsed.priority === p} onClick={() => { addToken(token, 'priority'); close(); }}>
                      <PriorityIcon priority={p} />
                      <span className="flex-1">{PRIORITY[p].label}</span>
                      {parsed.priority === p && <Check className="size-4 text-flame" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </HintPop>
          <HintPop icon={CalendarDays} label="due date" ariaLabel="Set a due date">
            {(close) => (
              <div>
                <ul aria-label="Due date">
                  {[['Today', 'today'], ['Tomorrow', 'tomorrow'], ['In 3 days', 'in 3 days'], ['Next week', 'next week']].map(([name, token]) => (
                    <li key={token}>
                      <button type="button" className={ROW} onClick={() => { addToken(token, 'due'); close(); }}>
                        <span className="flex-1">{name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <label className="mt-1 flex items-center gap-2 border-t border-line-1 px-2 pt-2 pb-1 text-xs text-ink-3">
                  Pick a day
                  <input
                    type="date"
                    aria-label="Pick a due day"
                    onChange={(e) => {
                      if (!e.target.value) return;
                      const [, mo, d] = e.target.value.split('-');
                      addToken(`${pad(Number(d))}/${pad(Number(mo))}`, 'due');
                      close();
                    }}
                    className="h-8 flex-1 rounded-md bg-surface-3 px-1.5 text-sm text-ink outline-none [color-scheme:inherit] max-sm:text-[16px]"
                  />
                </label>
              </div>
            )}
          </HintPop>
        </div>
        <div className="flex items-center gap-2">
          <Select
            size="sm"
            label="Column"
            value={column}
            onValueChange={setColumn}
            options={board.columns.map((c) => ({ value: c._id, label: c.name }))}
            className="w-36 bg-surface"
          />
          <button
            type="submit"
            disabled={parsed.title.length < 2 || create.isPending}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-flame px-3 text-[13px] font-semibold text-white transition-colors hover:bg-flame-hover disabled:opacity-45"
          >
            Create <CornerDownLeft className="size-3.5" />
          </button>
        </div>
      </div>
    </form>
  );
}
