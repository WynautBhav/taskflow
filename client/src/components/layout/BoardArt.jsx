import clsx from 'clsx';
import { CalendarDays } from 'lucide-react';
import { PriorityIcon } from '../board/TaskBits';

// A picture of a board that builds itself and then moves one card across: the product, drawn, not screenshotted.
// It is an illustration, so it holds no people and no names. `titles` shows generic task titles; without it every
// card is an abstract bar. Everything is aria-hidden and inert.

const LANES = [
  { id: 'a', name: 'To do', dot: 'var(--status-todo)', cards: [{ n: 14, title: 'Write the sponsor outline', p: 'medium' }, null] },
  { id: 'b', name: 'In progress', dot: 'var(--status-doing)', cards: [{ n: 11, title: 'Ship billing v2 checkout', p: 'high', due: 'Today' }] },
  { id: 'c', name: 'Done', dot: 'var(--status-done)', cards: [{ n: 9, title: 'Confirm the venue', p: 'low', done: true }] },
];
const MOVER = { n: 12, title: 'Fix Safari drag jitter', p: 'urgent', due: 'Tomorrow' };

function Bar({ w, className }) {
  return <span className={clsx('block h-2 rounded-full bg-hover-2', className)} style={{ width: w }} />;
}

function ArtCard({ card, titles, className, children }) {
  return (
    <div className={clsx('relative h-[84px] rounded-lg bg-surface-2 p-3 shadow-card', card.done && 'opacity-75', className)}>
      <div className="flex items-center gap-1.5 text-ink-3">
        <PriorityIcon priority={card.p} />
        {titles ? <span className="font-mono text-2xs">TF-{card.n}</span> : <Bar w={28} className="h-1.5" />}
      </div>
      {titles ? (
        <p className={clsx('mt-1.5 truncate text-sm font-medium', card.done ? 'text-ink-3 line-through decoration-ink-4' : 'text-ink')}>{card.title}</p>
      ) : (
        <Bar w="72%" className="mt-2.5 h-2.5" />
      )}
      <div className="mt-2.5 flex h-5 items-center">
        {card.due ? (
          titles ? (
            <span className={clsx('inline-flex h-5 items-center gap-1 rounded-xs px-1.5 font-mono text-2xs font-medium', card.due === 'Today' ? 'bg-flame-soft text-flame-text' : 'bg-warn-soft text-warn')}>
              <CalendarDays className="size-3" /> {card.due}
            </span>
          ) : (
            <Bar w={44} className="h-4 rounded-xs bg-flame-soft" />
          )
        ) : (
          <Bar w={36} className="h-1.5" />
        )}
      </div>
      {children}
    </div>
  );
}

export function BoardArt({ titles = false, className }) {
  return (
    <div aria-hidden inert className={clsx('pointer-events-none flex select-none gap-3', className)}>
      {LANES.map((lane, li) => (
        <div key={lane.id} className={clsx('min-w-0 flex-1 rounded-xl bg-surface-1 p-2 shadow-[0_0_0_1px_var(--line-1)]', li === 2 && 'max-sm:hidden')}>
          <div className="flex h-8 items-center gap-2 px-1.5">
            <span className="size-2 rounded-full" style={{ background: lane.dot }} />
            {titles ? <span className="truncate text-sm font-medium whitespace-nowrap text-ink">{lane.name}</span> : <Bar w={56} className="h-2.5" />}
          </div>
          <div className="mt-0.5 flex flex-col gap-2">
            {lane.cards.map((card, ci) =>
              card ? (
                <div key={ci} className="tf-reveal" style={{ animationDelay: `${li * 90 + ci * 140 + 120}ms` }}>
                  <ArtCard card={card} titles={titles} />
                </div>
              ) : (
                // The slot the moving card leaves behind (dashed, like the real board).
                <div key={ci} className="relative h-[84px]">
                  <div className="absolute inset-0 rounded-lg border border-dashed border-line-3 tf-art-ghost" />
                  {li === 0 && (
                    <div className="tf-art-card absolute inset-0 z-10">
                      <ArtCard card={MOVER} titles={titles}>
                        <span className="tf-art-ring" />
                        <svg width="16" height="16" viewBox="0 0 24 24" className="absolute -right-1.5 -bottom-2 drop-shadow-[0_1px_2px_var(--shadow-ink)]" style={{ fill: 'var(--flame)' }}>
                          <path d="M4 3 L19 11 L12 13 L9 20 Z" stroke="var(--canvas)" strokeWidth="1.6" strokeLinejoin="round" />
                        </svg>
                      </ArtCard>
                    </div>
                  )}
                </div>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
