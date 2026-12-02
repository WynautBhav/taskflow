import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, Square } from 'lucide-react';
import clsx from 'clsx';
import { toast } from 'sonner';
import { useBoardCtx } from '../../components/board/BoardLayout';
import { StandupDigest } from '../../components/board/StandupDigest';
import { PlanDay, SpeakUpdate } from '../../components/board/StandupVoice';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/States';
import { Kbd } from '../../components/ui/Kbd';
import { getSocket } from '../../lib/socket';
import { useAuth } from '../../stores/authStore';
import { firstName } from '../../lib/format';

const TURN_SECONDS = 60;
const DAY = 86400000;
const RING_R = 54;
const RING_C = 2 * Math.PI * RING_R;

const shuffle = (ids) => {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Shared standup state lives on the server; every client on the board sees the same turn.
function useStandup(boardId) {
  const [state, setState] = useState(null);
  const [ended, setEnded] = useState(false);
  const [ready, setReady] = useState(false);
  // What people said on their turn. Kept after the standup ends so the recap can still show it.
  const [notes, setNotes] = useState({});

  useEffect(() => {
    let socket;
    let cancelled = false;
    const onState = (s) => {
      setState((prev) => {
        if (!s && prev) setEnded(true);
        if (s) setEnded(false);
        return s || null;
      });
      if (s) setNotes(s.notes || {});
    };
    // Join the room first (idempotent): on a refresh this effect can run before the board layout's join.
    const fetchState = () => socket.emit('board:join', boardId, () => socket.emit('standup:get', { boardId }, (res) => { if (!cancelled) { setState(res?.state ?? null); if (res?.state) setNotes(res.state.notes || {}); setReady(true); } }));
    getSocket().then((s) => {
      if (cancelled) return;
      socket = s;
      s.on('standup:state', onState);
      s.on('connect', fetchState);
      if (s.connected) fetchState();
    });
    return () => {
      cancelled = true;
      if (!socket) return;
      socket.off('standup:state', onState);
      socket.off('connect', fetchState);
    };
  }, [boardId]);

  const MESSAGES = { active: 'A standup is already running.', forbidden: 'Only the presenter can do that.', 'not-members': 'Someone in the list is no longer on this board.', invalid: 'That request was not valid.' };
  const send = useCallback((event, payload = {}) => getSocket().then((s) => s.emit(event, { boardId, ...payload }, (res) => {
    if (res && res.ok === false) toast.error(MESSAGES[res.error] || 'Standup is unavailable right now. Try again.');
  })), [boardId]);
  // The speaker's live transcript: sent often, so failures (a turn that just moved on) stay quiet.
  const say = useCallback((text) => getSocket().then((s) => s.emit('standup:say', { boardId, text })), [boardId]);
  return { state, ended, ready, send, say, notes };
}

function Ring({ left, total, who }) {
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const low = left <= 10;
  return (
    <div className="relative size-36 shrink-0 sm:size-44">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={RING_R} fill="none" strokeWidth="6" className="stroke-line-3" />
        <circle
          cx="60" cy="60" r={RING_R} fill="none" strokeWidth="6" strokeLinecap="round"
          className={low ? 'stroke-bad' : 'stroke-flame'}
          strokeDasharray={RING_C} strokeDashoffset={RING_C * (1 - frac)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" role="timer" aria-label={`${Math.ceil(left)} seconds left for ${who}`}>
        <span className={clsx('tabular font-display text-4xl font-medium sm:text-5xl', low ? 'text-bad' : 'text-ink')}>{Math.ceil(left)}</span>
        <span className="text-xs text-ink-3">seconds</span>
      </div>
    </div>
  );
}

function Column({ title, tone, items, empty, openTask }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2 rounded-xl bg-surface-2 p-3 shadow-card">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <span className={clsx('size-2 rounded-full', tone)} aria-hidden />
        {title}
        <span className="tabular font-normal text-ink-3">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="text-[13px] text-ink-3">{empty}</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((t) => (
            <li key={t._id}>
              <button type="button" onClick={() => openTask?.(t._id)} className="flex w-full items-baseline gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors [@media(hover:hover)]:hover:bg-hover">
                <span className="tabular shrink-0 text-xs text-ink-3">{t.key}</span>
                <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{t.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function StandupView() {
  const { board, canEdit, members, byId, tasks, openTask } = useBoardCtx();
  const me = useAuth((s) => s.user);
  const { state, ended, ready, send, say, notes } = useStandup(board._id);
  const [now, setNow] = useState(() => Date.now());
  const myId = String(me?._id || '');
  const myNote = notes[myId] || '';

  // My draft while it is my turn; sent to the board at most every 400 ms so followers see it live.
  const [draft, setDraft] = useState('');
  const sayTimer = useRef(null);
  const onDraft = (text) => {
    setDraft(text);
    clearTimeout(sayTimer.current);
    sayTimer.current = setTimeout(() => say(text), 400);
  };
  useEffect(() => () => clearTimeout(sayTimer.current), []);

  const running = !!state && state.index < state.order.length;
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  const isPresenter = !!state && String(state.presenterId) === String(me?._id);
  // On the last person, Next finishes the standup for everyone instead of clamping in place.
  const onLast = !!state && state.index >= state.order.length - 1;
  const next = useCallback(() => send(onLast ? 'standup:end' : 'standup:next'), [onLast, send]);
  const personId = running ? state.order[state.index] : null;
  const person = personId ? byId[personId] : null;
  const myTurn = !!personId && String(personId) === myId;
  // A new turn starts from what the server already holds for that person (empty the first time).
  useEffect(() => {
    if (myTurn) setDraft(notes[myId] || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, state?.index]);

  useEffect(() => {
    if (!running || !isPresenter) return undefined;
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); send('standup:prev'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, isPresenter, send, next]);

  const doneIds = useMemo(() => new Set(board.columns.filter((c) => c.isDone).map((c) => c._id)), [board.columns]);
  // One person's three lists: finished in the last day, open, and open but waiting on an unfinished blocker.
  const columnsFor = useCallback((id, at) => {
    // The board context hands over the query result; the list itself is in .data.
    const raw = Array.isArray(tasks) ? tasks : tasks?.data || [];
    const list = raw.map((t) => (t.key ? t : { ...t, key: `${board.key}-${t.number}` }));
    const mine = list.filter((t) => (t.assignees || []).some((a) => String(a._id ?? a) === String(id)));
    const finished = new Map(list.map((t) => [t._id, doneIds.has(t.column) || !!t.completedAt]));
    const isBlocked = (t) => (t.blockedBy || []).some((b) => finished.has(b) && !finished.get(b));
    const open = mine.filter((t) => !doneIds.has(t.column));
    return {
      done: mine.filter((t) => doneIds.has(t.column) && t.completedAt && at - new Date(t.completedAt).getTime() <= DAY),
      doing: open.filter((t) => !isBlocked(t)),
      blocked: open.filter(isBlocked),
    };
  }, [tasks, doneIds, board.key]);
  const cols = useMemo(() => (personId ? columnsFor(personId, now) : { done: [], doing: [], blocked: [] }), [personId, columnsFor, now]);
  const recap = useMemo(() => members.map((m) => ({ m, ...columnsFor(m._id, now) })), [members, columnsFor, now]);

  const start = () => send('standup:start', { order: shuffle(members.map((m) => m._id)), turnSeconds: TURN_SECONDS });

  const digest = <StandupDigest boardId={board._id} onOpenTask={openTask} />;

  if (!members.length) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4 sm:p-8">
        <EmptyState title="A standup needs people" hint="Share the board to add teammates">
          Standup gives each person a minute to cover what they finished, what they are on and what is stuck. Add a teammate and give them a task to begin.
        </EmptyState>
      </div>
    );
  }

  if (running) {
    const total = state.turnSeconds || TURN_SECONDS;
    const left = Math.max(0, total - (now - new Date(state.turnStartedAt).getTime()) / 1000);
    const presenter = byId[state.presenterId];
    const upNext = state.order.slice(state.index + 1).map((id) => byId[id]).filter(Boolean);
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 p-4 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-3" aria-live="polite">
            {isPresenter ? 'You are presenting' : `Following ${presenter ? firstName(presenter.name) : 'the presenter'}`}
            <span className="tabular"> · {state.index + 1} of {state.order.length}</span>
          </p>
          {isPresenter && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" disabled={state.index === 0} onClick={() => send('standup:prev')}>
                <ChevronLeft className="size-4" /> Prev <Kbd>←</Kbd>
              </Button>
              <Button size="sm" onClick={next}>
                {state.index === state.order.length - 1 ? 'Finish' : 'Next'} <Kbd>→</Kbd> <ChevronRight className="size-4" />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => send('standup:end')}>
                <Square className="size-3.5" /> End
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-5 rounded-2xl bg-surface-1 p-5 shadow-card sm:flex-row sm:gap-8 sm:p-8">
          <Ring left={left} total={total} who={person?.name || 'this person'} />
          <div className="flex min-w-0 flex-col items-center gap-3 text-center sm:items-start sm:text-left">
            <Avatar user={person} size={56} />
            <h2 className="font-display text-3xl font-medium [overflow-wrap:anywhere] sm:text-4xl">{person?.name || 'Former member'}</h2>
            <p className="text-sm text-ink-3">Done yesterday, on today, stuck on.</p>
          </div>
        </div>

        {myTurn ? (
          <div className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4 shadow-card">
            <SpeakUpdate value={draft} onChange={onDraft} />
            <div><PlanDay boardId={board._id} note={draft} onOpenTask={openTask} /></div>
          </div>
        ) : (
          notes[String(personId)] && (
            <blockquote aria-live="polite" className="rounded-2xl bg-surface-2 p-4 shadow-card">
              <p className="text-xs text-ink-3">{person ? firstName(person.name) : 'They'} said</p>
              <p className="mt-1 text-[15px] [overflow-wrap:anywhere]">{notes[String(personId)]}</p>
            </blockquote>
          )
        )}

        <div className="grid gap-3 md:grid-cols-3">
          <Column title="Done in 24h" tone="bg-good" items={cols.done} empty="Nothing finished in the last day." openTask={openTask} />
          <Column title="Doing" tone="bg-warn" items={cols.doing} empty="Nothing open." openTask={openTask} />
          <Column title="Blocked" tone="bg-bad" items={cols.blocked} empty="Nothing blocked." openTask={openTask} />
        </div>

        <section aria-label="Up next" className="flex items-center gap-3 text-sm">
          <span className="text-ink-3">Up next</span>
          {upNext.length === 0 ? (
            <span className="text-ink-3">Last turn</span>
          ) : (
            <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1.5">
              {upNext.map((m) => (
                <li key={m._id} className="inline-flex items-center gap-1.5"><Avatar user={m} size={20} />{firstName(m.name)}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  const finished = ended || (!!state && state.index >= state.order.length);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-4 p-4 sm:p-8">
      <h2 className="font-display text-2xl font-medium">{finished ? 'Standup done' : 'Daily standup'}</h2>
      <p className="max-w-[56ch] text-sm text-ink-3">
        {finished ? 'Everyone has had a turn. Here is where each person stands.' : 'Everyone on the board follows along live. Each person gets a minute, in a shuffled order.'}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {canEdit && (
          <Button variant="flame" disabled={!ready} onClick={start}>
            <Play className="size-4" /> {finished ? 'Start again' : 'Start standup'}
          </Button>
        )}
        <PlanDay boardId={board._id} note={myNote} onOpenTask={openTask} />
        {digest}
      </div>
      {!canEdit && <p className="text-xs text-ink-3">Only editors can start a standup.</p>}

      <section aria-label="Where everyone stands" className="mt-2 flex w-full flex-col gap-3">
        <h3 className="text-sm font-medium">{finished ? 'Recap' : 'Where everyone stands'}</h3>
        <ul className="flex flex-col gap-3">
          {recap.map(({ m, done, doing, blocked }) => (
            <li key={m._id} className="rounded-xl bg-surface-2 p-3 shadow-card">
              <div className="flex items-center gap-2.5">
                <Avatar user={m} size={28} />
                <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                <span className="tabular text-xs text-ink-3">{done.length} done · {doing.length} doing · {blocked.length} blocked</span>
              </div>
              {notes[String(m._id)] && <p className="mt-2 pl-[38px] text-sm [overflow-wrap:anywhere]">“{notes[String(m._id)]}”</p>}
              {done.length + doing.length + blocked.length === 0 ? (
                <p className="mt-2 pl-[38px] text-[13px] text-ink-3">No tasks assigned.</p>
              ) : (
                <ul className="mt-1.5 flex flex-col pl-7">
                  {[[done, 'Done', 'bg-good'], [doing, 'Doing', 'bg-warn'], [blocked, 'Blocked', 'bg-bad']].flatMap(([items, label, tone]) =>
                    items.map((t) => (
                      <li key={t._id}>
                        <button type="button" onClick={() => openTask?.(t._id)} className="flex w-full items-baseline gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors [@media(hover:hover)]:hover:bg-hover focus-visible:outline-2 focus-visible:outline-flame">
                          <span className={clsx('size-2 shrink-0 self-center rounded-full', tone)} aria-hidden />
                          <span className="sr-only">{label}:</span>
                          <span className="tabular shrink-0 text-xs text-ink-3">{t.key}</span>
                          <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{t.title}</span>
                        </button>
                      </li>
                    )),
                  )}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
