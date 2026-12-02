import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useMatch, useParams, useSearchParams } from 'react-router-dom';
import { Command, History, Keyboard, Plus, Share2 } from 'lucide-react';
import clsx from 'clsx';
import { useBoard, useTasks } from '../../hooks/useBoards';
import { useBoardSocket } from '../../hooks/useLiveSocket';
import { useLive } from '../../stores/liveStore';
import { useAuth } from '../../stores/authStore';
import { Avatar } from '../ui/Avatar';
import { Kbd } from '../ui/Kbd';
import { ErrorState, Skeleton } from '../ui/States';
import { errorMessage } from '../../lib/api';
import { FlowStrip } from './FlowStrip';
import { QuickAdd } from './QuickAdd';
import { TaskDrawer } from './TaskDrawer';
import { ReplayBar } from './ReplayBar';
import { Dialog } from '../ui/Dialog';
import { ShareDialog } from './ShareDialog';
import { boardAt, replayRange } from '../../lib/replay';

const REPLAY_MS = 12000; // a whole board history plays in 12 seconds

const SHORTCUTS = [
  ['Ctrl K', 'Quick add a task'],
  ['/', 'Search and focus the board'],
  ['Ctrl Z', 'Undo the last move'],
  ['Space, arrows', 'Pick up a card and move it with the keyboard'],
  ['Enter', 'Open the focused card'],
  ['Esc', 'Close, clear the filter or leave replay'],
  ['?', 'Show these shortcuts'],
];

// Text entry swallows shortcuts; a slider or checkbox does not.
const typingInField = (e) =>
  (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !/^(range|checkbox|radio|button)$/.test(e.target.type)) || e.target.isContentEditable;
const dialogOpen = () => !!document.querySelector('[role="dialog"]');

const BoardCtx = createContext(null);
export const useBoardCtx = () => useContext(BoardCtx);

function Presence({ members }) {
  const online = useLive((s) => s.online);
  const connected = useLive((s) => s.connected);
  const me = useAuth((s) => s.user);
  const here = members.filter((m) => online.includes(m._id));
  const others = here.filter((m) => m._id !== me._id);
  return (
    <div className="flex items-center gap-2.5" aria-live="polite">
      <span className="inline-flex items-center">
        {here.slice(0, 5).map((m, i) => (
          <span key={m._id} className={clsx('relative rounded-full ring-2 ring-canvas', i && '-ml-2')} title={`${m.name} is here`}>
            <Avatar user={m} size={26} />
            <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-good ring-2 ring-canvas" aria-hidden />
          </span>
        ))}
      </span>
      <span className="hidden items-center gap-1.5 text-xs text-ink-3 sm:inline-flex">
        <span className={clsx('size-1.5 rounded-full', connected ? 'tf-live bg-good text-good' : 'bg-ink-4')} />
        {!connected ? 'Reconnecting…' : others.length ? `${others.map((o) => o.name.split(' ')[0]).join(', ')} ${others.length > 1 ? 'are' : 'is'} here` : 'Live'}
      </span>
    </div>
  );
}

// Loads one board, joins its live room, and frames every board tab with the same header.
export default function BoardLayout() {
  const { boardId } = useParams();
  const [params, setParams] = useSearchParams();
  const board = useBoard(boardId);
  const tasks = useTasks(boardId);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickColumn, setQuickColumn] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [replay, setReplay] = useState(null); // { at, playing } while replaying the board's history
  const onBoardTab = !!useMatch('/app/b/:boardId');
  useBoardSocket(boardId);

  const b = board.data?.board;
  const myRole = board.data?.myRole;
  const canEdit = (myRole === 'owner' || myRole === 'editor') && !replay;
  const range = useMemo(() => (b && tasks.data ? replayRange(b, tasks.data) : null), [b, tasks.data]);
  const shown = useMemo(() => (replay && b ? boardAt(tasks.data || [], b.columns, replay.at) : tasks.data), [replay, b, tasks.data]);

  // Play: advance the clock every frame until it reaches now.
  useEffect(() => {
    if (!replay?.playing || !range) return undefined;
    let raf;
    let last = performance.now();
    const step = (now) => {
      const dt = now - last;
      last = now;
      setReplay((r) => {
        if (!r?.playing) return r;
        const at = Math.min(range.to, r.at + ((range.to - range.from) / REPLAY_MS) * dt);
        return { at, playing: at < range.to };
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [replay?.playing, range]);

  // Cards that change column during replay flash and glide, the same way a teammate's move does.
  const lastColumns = useRef(null);
  useEffect(() => {
    if (!replay) {
      lastColumns.current = null;
      return;
    }
    const now = Object.fromEntries((shown || []).map((t) => [t._id, t.column]));
    const before = lastColumns.current;
    if (before) Object.entries(now).forEach(([id, col]) => before[id] && before[id] !== col && useLive.getState().flash(id));
    lastColumns.current = now;
  }, [shown, replay]);

  // Replay belongs to the board tab of this board only.
  useEffect(() => {
    setReplay(null);
  }, [onBoardTab, boardId]);

  const startReplay = () => {
    if (!range) return;
    openTask(null);
    setReplay({ at: range.from, playing: true });
  };
  const toggleReplay = () =>
    setReplay((r) => (r.at >= range.to ? { at: range.from, playing: true } : { ...r, playing: !r.playing }));
  const members = useMemo(() => (b?.members || []).map((m) => ({ ...m.user, role: m.role })), [b]);
  const byId = useMemo(() => Object.fromEntries(members.map((m) => [m._id, m])), [members]);
  const openTaskId = params.get('task');
  const openTask = (id) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('task', id); else n.delete('task'); return n; });
  const startQuickAdd = (columnId = null) => {
    setQuickColumn(columnId);
    setQuickOpen(true);
  };

  // Ctrl/Cmd + K opens the palette anywhere on the board. Viewers get search and jumps; create needs editor.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        startQuickAdd();
      } else if (e.key === '?' && !typingInField(e)) {
        e.preventDefault();
        setHelpOpen(true);
      } else if (e.key === 'Escape' && replay && !typingInField(e) && !dialogOpen()) {
        setReplay(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit, replay]);

  if (board.isLoading) {
    return (
      <div className="px-4 py-6 sm:px-6" role="status" aria-label="Loading board">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-8 w-72 max-w-full" />
        <Skeleton className="mt-6 h-2 w-full" />
        <div className="mt-10 flex gap-3 overflow-hidden">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[360px] w-[296px] shrink-0 rounded-xl" />)}</div>
      </div>
    );
  }
  if (board.error) return <div className="p-6"><ErrorState message={errorMessage(board.error)} onRetry={board.refetch} /></div>;

  const view = replay ? { ...tasks, data: shown } : tasks;
  const ctx = { board: b, myRole, canEdit, members, byId, tasks: view, openTask, startQuickAdd, replaying: !!replay };
  const shippedNow = replay ? (shown || []).filter((t) => b.columns.find((c) => c._id === t.column)?.isDone).length : 0;
  const tab = ({ isActive }) =>
    clsx(
      'inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-[var(--ease-hover)] pointer-coarse:h-11',
      isActive ? 'bg-surface-3 font-medium text-ink shadow-card' : 'text-ink-3 [@media(hover:hover)]:hover:text-ink',
    );

  return (
    <BoardCtx.Provider value={ctx}>
      <div className="flex min-h-[calc(100svh-48px)] flex-col">
        <header className="border-b border-line-1 px-4 pt-5 pb-3 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-mono text-xs text-ink-3">
                <span className="size-2.5 rounded-[3px]" style={{ background: b.color }} aria-hidden />
                {b.key} · {members.length} {members.length === 1 ? 'person' : 'people'}{myRole === 'viewer' ? ' · view only' : ''}{board.data?.adminView ? ' · admin view' : ''}
              </p>
              <h1 className="font-display mt-1.5 truncate text-2xl leading-none font-semibold">{b.name}</h1>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <Presence members={members} />
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="hidden size-9 items-center justify-center rounded-md text-ink-3 transition-colors [@media(hover:hover)]:hover:bg-hover-2 [@media(hover:hover)]:hover:text-ink md:inline-flex"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
              >
                <Keyboard className="size-[18px]" />
              </button>
              {myRole === 'owner' && (
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-surface-3 px-3 text-sm font-medium text-ink shadow-card transition-[background-color,transform] duration-150 active:scale-[0.97] pointer-coarse:min-h-11 [@media(hover:hover)]:hover:bg-surface-4"
                >
                  <Share2 className="size-4" /> Share
                </button>
              )}
              {onBoardTab && range && (
                <button
                  type="button"
                  onClick={replay ? () => setReplay(null) : startReplay}
                  aria-pressed={!!replay}
                  className={clsx(
                    'inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] pointer-coarse:min-h-11',
                    replay ? 'bg-flame-soft text-flame-text shadow-[0_0_0_1px_var(--flame-line)]' : 'bg-surface-3 text-ink shadow-card [@media(hover:hover)]:hover:bg-surface-4',
                  )}
                >
                  <History className="size-4" /> {replay ? 'Replaying' : 'Replay'}
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => startQuickAdd()}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-ink pr-2 pl-3 text-sm font-medium text-on-ink shadow-btn transition-[background-color,transform] duration-150 active:scale-[0.97] pointer-coarse:min-h-11 max-sm:pr-3 [@media(hover:hover)]:hover:bg-ink-2"
                >
                  <Plus className="size-4" /> New task
                  <span className="hidden items-center gap-0.5 rounded-xs bg-on-ink/10 px-1.5 py-1 font-mono text-2xs leading-none sm:inline-flex"><Command className="size-3" />K</span>
                </button>
              )}
            </div>
          </div>
          <FlowStrip columns={b.columns} tasks={view.data || []} />
          <nav aria-label="Board views" className="mt-4 -mb-0.5 flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg bg-surface-1 p-0.5 shadow-[0_0_0_1px_var(--line-1)] [scrollbar-width:none]">
            <NavLink end to={`/app/b/${boardId}`} className={tab}>Board</NavLink>
            <NavLink to={`/app/b/${boardId}/flow`} className={tab}>Flow</NavLink>
            <NavLink to={`/app/b/${boardId}/calendar`} className={tab}>Calendar</NavLink>
            <NavLink to={`/app/b/${boardId}/dashboard`} className={tab}>Dashboard</NavLink>
            <NavLink to={`/app/b/${boardId}/automations`} className={tab}>Automations</NavLink>
            <NavLink to={`/app/b/${boardId}/team`} className={tab}>Team</NavLink>
            <NavLink to={`/app/b/${boardId}/standup`} className={tab}>Standup</NavLink>
            <NavLink to={`/app/b/${boardId}/settings`} className={tab}>Members & settings</NavLink>
          </nav>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      </div>
      <QuickAdd open={quickOpen} onOpenChange={setQuickOpen} columnId={canEdit ? quickColumn : null} />
      {replay && range && (
        <ReplayBar
          range={range}
          at={replay.at}
          playing={replay.playing}
          shipped={shippedNow}
          total={(shown || []).length}
          onSeek={(at) => setReplay({ at, playing: false })}
          onToggle={toggleReplay}
          onExit={() => setReplay(null)}
        />
      )}
      <Dialog open={helpOpen} onOpenChange={setHelpOpen} title="Keyboard shortcuts" description="Everything on the board works without a mouse.">
        <dl className="divide-y divide-line-1">
          {SHORTCUTS.map(([k, what]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-sm text-ink-2">{what}</dt>
              <dd className="flex shrink-0 gap-1">
                {k.split(' ').map((part) => (
                  <Kbd key={part} className="h-6 min-w-6 text-xs">{part.replace(',', '')}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </Dialog>
      {myRole === 'owner' && <ShareDialog boardId={boardId} open={shareOpen} onOpenChange={setShareOpen} />}
      <TaskDrawer taskId={openTaskId} onClose={() => openTask(null)} />
    </BoardCtx.Provider>
  );
}
