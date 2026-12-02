import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import clsx from 'clsx';
import NumberFlow from '@number-flow/react';
import { Wordmark } from '../components/layout/Logo';
import { BoardArt } from '../components/layout/BoardArt';
import { ThemeToggle, setTheme, useTheme } from '../components/layout/ThemeToggle';
import { buttonStyles } from '../components/ui/Button';
import { Kbd } from '../components/ui/Kbd';
import { PriorityIcon } from '../components/board/TaskBits';

// Everything drawn on this page is an illustration made from the app's own tokens and parts.
// It holds no people, no names and no invented numbers; dates are computed from today.

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Fires once when the element scrolls into view (a little before it is fully on screen).
function useInView() {
  const ref = useRef(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { rootMargin: '0px 0px -80px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}

// opacity + 12px rise, once. Hidden until seen, so a late observer never flashes content.
function Reveal({ children, delay = 0, className, as: Tag = 'div' }) {
  const [ref, seen] = useInView();
  return (
    <Tag ref={ref} className={clsx(seen ? 'tf-reveal' : 'opacity-0', className)} style={seen ? { animationDelay: `${delay}ms` } : undefined}>
      {children}
    </Tag>
  );
}

const NAV = [
  ['Board', '#board'],
  ['Live', '#live'],
  ['Keyboard', '#keyboard'],
  ['Views', '#views'],
];

function Nav() {
  return (
    <header className="sticky top-3 z-30 px-3 sm:px-5">
      <nav aria-label="Site" className="tf-blur mx-auto flex h-12 max-w-[1080px] items-center justify-between rounded-2xl bg-surface-1/75 pr-1.5 pl-4 shadow-[0_0_0_1px_var(--line-2),inset_0_1px_0_var(--highlight)] backdrop-blur-md">
        <Wordmark />
        <ul className="hidden items-center gap-1 md:flex">
          {NAV.map(([label, href]) => (
            <li key={href}>
              <a href={href} className="inline-flex h-8 items-center rounded-md px-3 text-sm text-ink-2 transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover [@media(hover:hover)]:hover:text-ink">{label}</a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link to="/login" className="inline-flex h-9 items-center rounded-md px-3 text-sm text-ink-2 transition-colors duration-150 [@media(hover:hover)]:hover:text-ink pointer-coarse:min-h-11">Log in</Link>
          <Link to="/register" className={buttonStyles({ variant: 'primary', size: 'sm' }) + ' rounded-full'}>Start free</Link>
        </div>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden" aria-labelledby="hero-h">
      <div className="tf-vignette pointer-events-none absolute inset-x-0 top-0 h-[640px]" aria-hidden />
      <div className="relative mx-auto max-w-[1180px] px-5 pt-14 sm:px-8 sm:pt-24">
        <h1 id="hero-h" className="font-display max-w-[11ch] text-[40px] leading-none font-medium tracking-[-0.04em] sm:text-6xl lg:text-[72px]">
          <span className="text-ink">Boards that </span>
          <span className="font-serif text-[1.1em] font-normal text-flame-text italic">move.</span>
        </h1>
        <p className="mt-5 max-w-[46ch] text-lg text-ink-3">
          A task board your whole team sees update live. Drag a card and everyone watches it land, with the deadlines, calendar and numbers one tab away.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link to="/register" className={buttonStyles({ variant: 'flame', size: 'lg' }) + ' max-sm:w-full'}>Start a board <ArrowRight className="size-4" aria-hidden /></Link>
          <a href="#board" className="inline-flex h-11 items-center gap-1.5 text-base text-ink-2 transition-colors [@media(hover:hover)]:hover:text-ink">See how it works</a>
        </div>
        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-2xs text-ink-3">
          Sign up with an email <span aria-hidden>·</span> <Kbd>mod</Kbd><Kbd>K</Kbd> adds a task from anywhere
        </p>
        <Reveal delay={150} className="relative mt-12 sm:mt-16">
          <div className="rounded-xl bg-canvas p-2 shadow-window sm:p-3">
            <div className="mb-2 flex items-center gap-2 px-1.5 sm:mb-3">
              <span className="size-2.5 rounded-[3px] bg-flame" aria-hidden />
              <span className="font-mono text-2xs text-ink-3">TF · Product launch</span>
              <span className="ml-auto inline-flex items-center gap-1.5 text-2xs text-ink-3"><span className="tf-live size-1.5 rounded-full bg-good text-good" aria-hidden />Live</span>
            </div>
            <BoardArt titles />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// One beat of the story: copy on one side, a live fragment on the other, hairline above.
function Beat({ id, title, children, fragment, flip }) {
  return (
    <section id={id} className="border-t border-line-1" aria-labelledby={`${id}-h`}>
      <div className="mx-auto grid max-w-[1180px] items-center gap-10 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-2 lg:gap-20">
        <Reveal className={clsx(flip && 'lg:order-2')}>
          <h2 id={`${id}-h`} className="font-display text-[32px] leading-[1.05] font-medium sm:text-4xl">{title}</h2>
          <p className="mt-4 max-w-[44ch] text-base text-ink-3">{children}</p>
        </Reveal>
        <Reveal delay={90}>{fragment}</Reveal>
      </div>
    </section>
  );
}

function DragFragment() {
  return (
    <div aria-hidden inert className="select-none rounded-xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)]">
      <div className="mb-3 flex items-center gap-2 px-1"><span className="size-2 rounded-full bg-status-doing" /><span className="text-sm font-medium">In progress</span><span className="font-mono text-xs text-ink-3">3</span></div>
      <div className="flex flex-col gap-2">
        <div className="rounded-lg bg-surface-2 p-3 shadow-card"><span className="font-mono text-2xs text-ink-3">TF-8</span><p className="mt-1 text-sm font-medium">Wire uploads to the drawer</p></div>
        <div className="relative h-0.5 rounded-full bg-flame" />
        <div className="relative z-10 -my-1 rotate-[1.5deg] scale-[1.02] rounded-lg bg-surface-2 p-3 shadow-lift">
          <div className="flex items-center gap-1.5 text-ink-3"><PriorityIcon priority="high" /><span className="font-mono text-2xs">TF-11</span></div>
          <p className="mt-1 text-sm font-medium">Ship billing v2 checkout</p>
        </div>
        <div className="rounded-lg border border-dashed border-line-3 p-3 opacity-80"><span className="font-mono text-2xs text-ink-3">TF-11</span><p className="mt-1 text-sm text-ink-3">Where it was</p></div>
        <div className="rounded-lg bg-surface-2 p-3 shadow-card"><span className="font-mono text-2xs text-ink-3">TF-9</span><p className="mt-1 text-sm font-medium">Review the empty states</p></div>
      </div>
    </div>
  );
}

function LiveFragment() {
  return (
    <div aria-hidden inert className="select-none rounded-xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)]">
      <div className="flex items-center gap-3 px-1">
        <span className="inline-flex">
          {[28, 200, 150].map((h, i) => <span key={h} className={clsx('hue-avatar size-6 rounded-full ring-2 ring-surface-1', i && '-ml-2')} style={{ '--h': h }} />)}
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-3"><span className="tf-live size-1.5 rounded-full bg-good text-good" />3 people on this board</span>
      </div>
      <div className="relative mt-4 rounded-lg bg-surface-2 p-3 shadow-[0_0_0_2px_oklch(var(--cursor-l)_var(--cursor-c)_200)]">
        <div className="flex items-center gap-1.5 text-ink-3"><PriorityIcon priority="urgent" /><span className="font-mono text-2xs">TF-12</span>
          <span className="hue-chip ml-auto inline-flex items-center gap-1 rounded-full py-px pr-2 pl-px text-2xs font-medium" style={{ '--h': 200 }}><span className="hue-avatar size-4 rounded-full" style={{ '--h': 200 }} />viewing</span>
        </div>
        <p className="mt-1.5 text-sm font-medium">Fix Safari drag jitter</p>
        <p className="mt-2 flex items-center gap-2 text-xs text-ink-3"><span className="tf-dots inline-flex gap-[3px]"><i /><i /><i /></span>someone is typing a comment</p>
        <svg width="16" height="16" viewBox="0 0 24 24" className="absolute -right-2 -bottom-3 drop-shadow-[0_1px_2px_var(--shadow-ink)]" style={{ fill: 'oklch(var(--cursor-l) var(--cursor-c) 150)' }}>
          <path d="M4 3 L19 11 L12 13 L9 20 Z" stroke="var(--canvas)" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </div>
      <p className="mt-3 px-1 font-mono text-2xs text-ink-3">Illustration. On a real board these are your teammates.</p>
    </div>
  );
}

const ACTIONS = ['Move to Review', 'Move to Done', 'Move to In progress', 'Assign to me', 'Set priority: high', 'Copy link'];

// The palette moment. It types itself once when scrolled into view; the real palette has no animation at all.
function PaletteDemo() {
  const [ref, seen] = useInView();
  const target = 'move to review';
  const [n, setN] = useState(() => (reducedMotion() ? target.length : 0));
  useEffect(() => {
    if (!seen || n >= target.length) return undefined;
    const t = setTimeout(() => setN((v) => v + 1), n === 0 ? 500 : 70);
    return () => clearTimeout(t);
  }, [seen, n]);
  const typed = target.slice(0, n);
  const words = typed.split(' ').filter(Boolean);
  const shown = ACTIONS.filter((a) => words.every((w) => a.toLowerCase().includes(w)));
  return (
    <div ref={ref} aria-hidden inert className="select-none overflow-hidden rounded-xl bg-surface-4 shadow-window">
      <div className="flex items-center gap-2 border-b border-line-2 px-4 py-3">
        <span className="font-mono text-2xs text-ink-3">TF-12</span>
        <span className="text-sm text-ink">{typed}</span>
        <span className="h-4 w-px bg-flame" />
        <Kbd className="ml-auto">Esc</Kbd>
      </div>
      <ul className="p-1.5">
        {shown.map((a, i) => (
          <li key={a} className={clsx('flex h-9 items-center justify-between rounded-md px-2.5 text-sm', i === 0 && words.length > 1 ? 'bg-hover-2 text-ink' : 'text-ink-2')}>
            {a}
            {i === 0 && words.length > 1 && <Kbd>↵</Kbd>}
          </li>
        ))}
        {!shown.length && <li className="px-2.5 py-3 text-sm text-ink-3">No action matches.</li>}
      </ul>
    </div>
  );
}

// ----- bento -----
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);

function CalendarTile() {
  const today = new Date();
  const first = startOfMonth(today);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: 35 }, (_, i) => i - lead + 1);
  // Due pills sit on offsets from today, so the picture is always current. Titles are generic.
  const pills = { 2: 'Ship billing v2', 3: 'Fix Safari jitter', 5: 'Write copy' };
  const by = Object.fromEntries(Object.entries(pills).map(([off, t]) => [today.getDate() + Number(off), t]));
  return (
    <div aria-hidden inert className="select-none">
      <div className="mb-3 flex items-center justify-between px-1">
        <span className="font-display text-lg font-medium">{today.toLocaleString('en-GB', { month: 'long', year: 'numeric' })}</span>
        <span className="font-mono text-2xs text-ink-3">Calendar</span>
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded-lg border border-line-1 bg-surface-2">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="border-b border-line-1 py-1 text-center font-mono text-2xs text-ink-3">{d}</span>)}
        {cells.map((d, i) => {
          const inMonth = d >= 1 && d <= days;
          const isToday = inMonth && d === today.getDate();
          return (
            <div key={i} className={clsx('relative h-12 border-t border-r border-line-1 p-1 sm:h-14', i % 7 > 4 && 'bg-surface-1', i % 7 === 6 && 'border-r-0', isToday && 'bg-flame-soft')}>
              {inMonth && <span className={clsx('inline-flex size-5 items-center justify-center rounded-full font-mono text-2xs', isToday ? 'bg-flame font-semibold text-flame-ink' : 'text-ink-3')}>{d}</span>}
              {by[d] && <span className="absolute inset-x-1 bottom-1 hidden h-[18px] items-center truncate rounded-xs bg-info-soft px-1 text-2xs text-info shadow-[inset_2px_0_0_var(--info)] sm:flex">{by[d]}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChartTile() {
  const [ref, seen] = useInView();
  const pts = [10, 11, 11, 13, 12, 14, 13, 11, 10, 9, 7, 6, 4, 3]; // an example burndown, not data
  const max = 14;
  const path = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * 240} ${60 - (v / max) * 56}`).join(' ');
  return (
    <div ref={ref} aria-hidden inert className="select-none">
      <div className="flex items-baseline justify-between px-1">
        <span className="text-xs text-ink-3">Open tasks</span>
        <span className="font-mono text-2xs text-ink-3">Burndown</span>
      </div>
      <p className="mt-1 px-1 font-display text-2xl font-medium"><NumberFlow value={seen ? 3 : 0} className="tabular" /></p>
      <svg viewBox="0 0 240 64" className="mt-3 w-full" preserveAspectRatio="none">
        <path d={path} fill="none" stroke="var(--ink-3)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" className={seen ? 'tf-draw' : ''} vectorEffect="non-scaling-stroke" />
        <circle cx="240" cy={60 - (3 / max) * 56} r="3" fill="var(--flame)" />
      </svg>
      <p className="mt-3 px-1 font-mono text-2xs text-ink-3">Illustration. Yours draws from real tasks.</p>
    </div>
  );
}

const KEYS = [
  [['mod', 'K'], 'Add a task'],
  [['/'], 'Search the board'],
  [['mod', 'Z'], 'Undo a move'],
  [['?'], 'All shortcuts'],
];

function KeysTile() {
  return (
    <ul className="flex flex-col gap-2.5">
      {KEYS.map(([keys, what]) => (
        <li key={what} className="flex items-center justify-between gap-3 text-sm text-ink-2">
          {what}
          <span className="flex gap-1">{keys.map((k) => <Kbd key={k} className="h-6 min-w-6 text-xs">{k}</Kbd>)}</span>
        </li>
      ))}
    </ul>
  );
}

function ThemeTile() {
  const theme = useTheme();
  return (
    <div>
      <div role="group" aria-label="Theme" className="inline-flex rounded-lg bg-surface-1 p-0.5 shadow-[0_0_0_1px_var(--line-2)]">
        {['dark', 'light'].map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={theme === t}
            onClick={() => setTheme(t)}
            className={clsx('h-8 rounded-md px-4 text-sm capitalize transition-[background-color,color,box-shadow] duration-150 pointer-coarse:min-h-11', theme === t ? 'bg-surface-3 font-medium text-ink shadow-card' : 'text-ink-3 [@media(hover:hover)]:hover:text-ink')}
          >
            {t}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-3">It follows your system until you choose. The choice is remembered on this device.</p>
    </div>
  );
}

function Tile({ title, children, className, hint }) {
  return (
    <Reveal className={clsx('rounded-xl bg-surface-2 p-5 shadow-card', className)}>
      <h3 className="mb-4 font-display text-base font-medium">{title}</h3>
      {children}
      {hint && <p className="mt-4 text-sm text-ink-3">{hint}</p>}
    </Reveal>
  );
}

function Bento() {
  return (
    <section id="views" className="border-t border-line-1" aria-labelledby="views-h">
      <div className="mx-auto max-w-[1180px] px-5 py-20 sm:px-8 sm:py-28">
        <Reveal>
          <h2 id="views-h" className="font-display max-w-[18ch] text-[32px] leading-[1.05] font-medium sm:text-4xl">One board, <span className="text-ink-3">every way to look at it.</span></h2>
        </Reveal>
        <div className="mt-10 grid gap-3 md:grid-cols-3">
          <Tile title="Calendar" className="md:col-span-2" hint="Every due date lands on its day. Drag to reschedule."><CalendarTile /></Tile>
          <Tile title="Dashboard" className="md:row-span-2"><ChartTile /><p className="mt-4 text-sm text-ink-3">Open, due this week, overdue and what shipped, from the same tasks you move.</p></Tile>
          <Tile title="Keyboard"><KeysTile /></Tile>
          <Tile title="Dark and light"><ThemeTile /></Tile>
        </div>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section className="border-t border-line-1" aria-labelledby="cta-h">
      <div className="relative mx-auto max-w-[1180px] px-5 py-24 sm:px-8 sm:py-32">
        <Reveal>
          <h2 id="cta-h" className="font-display max-w-[14ch] text-[40px] leading-none font-medium sm:text-6xl">
            Start a board, <span className="font-serif text-[1.1em] font-normal text-flame-text italic">together.</span>
          </h2>
          <p className="mt-5 max-w-[44ch] text-lg text-ink-3">Make one in a minute. Share the six character code and your team is on it.</p>
          <Link to="/register" className={buttonStyles({ variant: 'flame', size: 'lg' }) + ' mt-8'}>Create an account <ArrowRight className="size-4" aria-hidden /></Link>
        </Reveal>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line-1">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-x-8 gap-y-4 px-5 py-8 sm:px-8">
        <p className="text-sm text-ink-3">Built for CS1237, a MERN semester project.</p>
        <ul className="flex gap-1 text-sm">
          <li><Link to="/login" className="inline-flex h-9 items-center rounded-md px-3 text-ink-2 [@media(hover:hover)]:hover:text-ink pointer-coarse:min-h-11">Log in</Link></li>
          <li><Link to="/register" className="inline-flex h-9 items-center rounded-md px-3 text-ink-2 [@media(hover:hover)]:hover:text-ink pointer-coarse:min-h-11">Create an account</Link></li>
        </ul>
      </div>
    </footer>
  );
}

export default function Landing() {
  return (
    <div className="min-h-svh bg-canvas text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-on-ink">Skip to content</a>
      <Nav />
      <main id="main">
        <Hero />
        <Beat id="board" title={<>Drag anything. <span className="text-ink-3">The lane makes room.</span></>} fragment={<DragFragment />}>
          Cards move between lanes the way they would on a wall. A flame line shows where it will land, the card settles, and the order is saved for everyone.
        </Beat>
        <Beat id="live" flip title={<>Everyone, live. <span className="text-ink-3">No refresh.</span></>} fragment={<LiveFragment />}>
          See who is on the board and which card they have open. Moves, comments and cursors show up the moment they happen, so nobody asks what changed.
        </Beat>
        <Beat id="keyboard" title={<>Do it from the keyboard. <span className="text-ink-3">Nothing to wait for.</span></>} fragment={<PaletteDemo />}>
          Press Ctrl K, type what you mean, press Enter. Add a task with its person, day and priority in one line, and move, assign or search without lifting your hands.
        </Beat>
        <Bento />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}
