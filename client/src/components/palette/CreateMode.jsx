import { useEffect, useMemo, useRef, useState } from 'react';
import { AtSign, CalendarDays, CornerDownLeft, Flag, Hash } from 'lucide-react';
import { toast } from 'sonner';
import { useTaskActions } from '../../hooks/useBoards';
import { useLive } from '../../stores/liveStore';
import { quickParse } from '../../lib/quickParse';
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
          <span key={m._id} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#e4ecff] pr-2.5 pl-1 text-[13px] font-medium text-[#22408f]">
            <Avatar user={m} size={20} /> {firstName(m.name)}
          </span>
        ))}
        {parsed.due && (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-good-bg px-2.5 text-[13px] font-medium text-good">
            <CalendarDays className="size-3.5" /> {relativeDay(parsed.due)}
          </span>
        )}
        {parsed.priority && (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-flame-soft px-2.5 text-[13px] font-medium text-[#b33a0c]">
            <PriorityIcon priority={parsed.priority} /> {PRIORITY[parsed.priority].label}
          </span>
        )}
        {parsed.labels.map((l) => (
          <span
            key={l}
            className="inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-medium"
            style={{ background: `hsl(${labelHue(l)} 70% 93%)`, color: `hsl(${labelHue(l)} 45% 32%)` }}
          >
            #{l}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-bg px-5 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1">
            <AtSign className="size-3.5" /> person
          </span>
          <span className="inline-flex items-center gap-1">
            <Hash className="size-3.5" /> label
          </span>
          <span className="inline-flex items-center gap-1">
            <Flag className="size-3.5" /> !high
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="size-3.5" /> fri, tomorrow, 25/12
          </span>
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
