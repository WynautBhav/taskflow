import { forwardRef, useLayoutEffect, useRef } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, CheckSquare, Paperclip } from 'lucide-react';
import clsx from 'clsx';
import { useLive } from '../../stores/liveStore';
import { AvatarStack, Avatar } from '../ui/Avatar';
import { dueState, firstName } from '../../lib/format';
import { LabelChip, PriorityIcon } from './TaskBits';
import { CardBadges } from './CardBadges';

const TONE = {
  bad: 'bg-bad-soft text-bad',
  flame: 'bg-flame-soft text-flame-text',
  warn: 'bg-warn-soft text-warn',
  muted: 'text-ink-3',
};

// Where every card was last drawn, relative to the board surface, so a card moved by someone else
// can glide from its old place to its new one (FLIP), even across columns.
const lastRects = new Map();

export const CardFace = forwardRef(function CardFace({ task, boardKey, viewers = [], typingBy, shipped, justShipped, flashing, dragging, className, ...props }, ref) {
  const due = dueState(task);
  const checklist = task.checklist || [];
  const ticked = checklist.filter((c) => c.done).length;
  return (
    <div
      ref={ref}
      data-task-id={task._id}
      className={clsx(
        'group relative rounded-lg bg-surface-2 p-3 text-left transition-[box-shadow,opacity] duration-150 ease-[var(--ease-hover)]',
        dragging ? 'shadow-lift' : 'shadow-card [@media(hover:hover)]:hover:shadow-card-hover',
        flashing && 'tf-flash',
        shipped && 'opacity-75',
        className,
      )}
      style={viewers[0] ? { boxShadow: `0 0 0 2px oklch(var(--cursor-l) var(--cursor-c) ${viewers[0].hue ?? 200})` } : undefined}
      {...props}
    >
      <div className="flex items-center gap-1.5 text-ink-3">
        <PriorityIcon priority={task.priority} />
        <span className="font-mono text-2xs tabular">{boardKey}-{task.number}</span>
        {viewers.length > 0 && (
          <span className="hue-chip ml-auto inline-flex max-w-[60%] items-center gap-1 truncate rounded-full py-px pr-2 pl-px text-2xs font-medium" style={{ '--h': viewers[0].hue ?? 200 }}>
            <Avatar user={viewers[0]} size={16} /> {firstName(viewers[0].name)} {typingBy?.userId === viewers[0]._id ? 'is typing…' : 'is viewing'}
          </span>
        )}
      </div>
      <p className={clsx('mt-1.5 line-clamp-2 text-sm leading-snug font-medium', shipped ? 'text-ink-3 line-through decoration-ink-4' : 'text-ink')}>{task.title}</p>
      {task.labels?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {task.labels.slice(0, 2).map((l) => <LabelChip key={l} label={l} />)}
          {task.labels.length > 2 && <span className="inline-flex h-[18px] items-center font-mono text-2xs text-ink-3">+{task.labels.length - 2}</span>}
        </div>
      )}
      <div className="mt-2.5 flex min-h-5 items-center gap-2 text-xs empty:hidden">
        {due && (
          <span className={clsx('inline-flex h-5 items-center gap-1 rounded-xs font-mono text-2xs font-medium', due.tone !== 'muted' && 'px-1.5', TONE[due.tone])}>
            <CalendarDays className="size-3" /> {due.label}
          </span>
        )}
        {checklist.length > 0 && (
          <span className={clsx('inline-flex items-center gap-1 font-mono text-2xs', ticked === checklist.length ? 'text-good' : 'text-ink-3')}>
            <CheckSquare className="size-3" /> <span className="tabular">{ticked}/{checklist.length}</span>
          </span>
        )}
        {task.attachments?.length > 0 && (
          <span className="inline-flex items-center gap-1 font-mono text-2xs text-ink-3">
            <Paperclip className="size-3" /> <span className="tabular">{task.attachments.length}</span>
          </span>
        )}
        <CardBadges task={task} />
        {task.assignees?.length > 0 && <span className="ml-auto"><AvatarStack users={task.assignees} size={20} max={3} ringClass="ring-surface-2" /></span>}
      </div>
      {shipped && (
        <span
          className={clsx(
            'pointer-events-none absolute top-2 right-2 rounded-xs border border-good/60 px-1.5 py-px font-mono text-2xs font-medium tracking-[0.08em] text-good uppercase',
            justShipped ? 'tf-stamp' : 'rotate-[-6deg]',
          )}
          aria-label="Shipped"
        >
          Shipped
        </span>
      )}
    </div>
  );
});

export function SortableCard({ task, boardKey, canEdit, onOpen, surfaceRef, justShipped, viewers, typingBy, isDone, dimmed, arriving }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task._id, disabled: !canEdit, data: { column: task.column } });
  const flashAt = useLive((s) => s.flashes[task._id]);
  const flashing = flashAt && Date.now() - flashAt < 1600;
  const node = useRef(null);
  const animatedFor = useRef(0); // the flash this card has already glided for

  // Glide from the old spot when this card was moved by someone else.
  useLayoutEffect(() => {
    const el = node.current;
    const surface = surfaceRef?.current;
    if (!el || !surface) return;
    const s = surface.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const now = { x: r.left - s.left, y: r.top - s.top };
    const prev = lastRects.get(task._id);
    lastRects.set(task._id, now);
    // Animate once per flash; replay re-renders every frame and must not restart the glide.
    if (!prev || !flashing || isDragging || animatedFor.current === flashAt) return;
    const dx = prev.x - now.x;
    const dy = prev.y - now.y;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    animatedFor.current = flashAt;
    el.animate([{ transform: `translate(${dx}px, ${dy}px) rotate(${dx > 0 ? -1.5 : 1.5}deg)`, zIndex: 20 }, { transform: 'none' }], {
      duration: 300,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    });
  });

  return (
    <li
      ref={(el) => {
        setNodeRef(el);
        node.current = el;
      }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx('list-none transition-[opacity,filter] duration-200 ease-[var(--ease-out)]', isDragging && 'relative z-30', dimmed && 'opacity-25 saturate-0', arriving && 'tf-arrive')}
    >
      <CardFace
        task={task}
        boardKey={boardKey}
        viewers={viewers}
        typingBy={typingBy}
        shipped={isDone && !!task.completedAt}
        justShipped={justShipped || (flashing && isDone && !!task.completedAt)}
        flashing={flashing}
        role="button"
        tabIndex={0}
        aria-label={`${boardKey}-${task.number} ${task.title}. Open details${canEdit ? ', or press space to pick up and move' : ''}`}
        className={clsx(canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer', isDragging && 'opacity-30 outline-1 outline-dashed outline-line-3')}
        onClick={() => onOpen(task._id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onOpen(task._id);
          listeners?.onKeyDown?.(e);
        }}
        {...attributes}
        {...(canEdit ? { onPointerDown: listeners?.onPointerDown, onTouchStart: listeners?.onTouchStart } : {})}
      />
    </li>
  );
}
