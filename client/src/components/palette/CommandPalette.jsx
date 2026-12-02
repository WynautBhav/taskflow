import { useEffect, useMemo, useRef, useState } from 'react';
import { Command } from 'cmdk';
import * as RD from '@radix-ui/react-dialog';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowRight, Check, CornerDownLeft, Plus, Search, Workflow, X } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../../lib/api';
import { keys, useBoard, useBoards, useTaskActions, useTasks } from '../../hooks/useBoards';
import { useDebounced } from '../../hooks/useDebounced';
import { useAuth } from '../../stores/authStore';
import { navCommands, rankCommands, rankTasks, taskCommands } from '../../lib/commands';
import { PRIORITY } from '../../lib/format';
import { Avatar } from '../ui/Avatar';
import { PriorityIcon } from '../board/TaskBits';
import { CreateMode } from './CreateMode';
import { VoiceButton } from './VoiceButton';

const ROW =
  'group/row flex min-h-11 w-full cursor-default items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] text-ink outline-none data-[selected=true]:bg-panel';
const GROUP =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-[0.06em] [&_[cmdk-group-heading]]:text-muted [&_[cmdk-group-heading]]:uppercase';

const asTargetRow = (task, board) => ({ type: 'task', id: `task:${task._id}`, task, board });

// Orders a card at the end of a column, wherever its board is (that board's list may not be loaded yet).
async function endOrder(qc, boardId, columnId) {
  const list = await qc.ensureQueryData({
    queryKey: keys.tasks(boardId),
    queryFn: () => api.get(`/boards/${boardId}/tasks`, { params: { limit: 200 } }).then((r) => r.data.tasks),
  });
  const orders = list.filter((t) => t.column === columnId).map((t) => t.order);
  return orders.length ? Math.max(...orders) + 1024 : 1024;
}

function useRoute() {
  const match = useMatch('/app/b/:boardId/*');
  const [params, setParams] = useSearchParams();
  return { boardId: match?.params.boardId ?? null, openTaskId: params.get('task'), params, setParams };
}

// Ctrl+K: find a task (typo tolerant), run an action on it, jump to a board or page, or create a task.
// Tab on a task row lists the actions for that task. It works on its own, so it can be mounted anywhere
// inside the router and the query client.
export function CommandPalette({ open, onOpenChange, columnId = null }) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="rr-overlay fixed inset-0 z-40 bg-ink/25 backdrop-blur-[2px]" />
        {/* The body mounts when the palette opens, so every opening starts clean. */}
        <PaletteBody onOpenChange={onOpenChange} columnId={columnId} />
      </RD.Portal>
    </RD.Root>
  );
}

function PaletteBody({ onOpenChange, columnId }) {
  const { boardId, openTaskId, setParams } = useRoute();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const boardQ = useBoard(boardId);
  const tasksQ = useTasks(boardId);
  const boardsQ = useBoards();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState({ key: '', id: '' }); // the row the arrows moved to, for this list
  const [target, setTarget] = useState(null); // { task, board } while in actions mode
  const listRef = useRef(null);

  const board = boardQ.data?.board;
  const myRole = boardQ.data?.myRole;
  const members = useMemo(() => (board?.members || []).map((m) => ({ ...m.user, role: m.role })), [board]);
  const canCreate = !!board && (myRole === 'owner' || myRole === 'editor');
  const localTasks = tasksQ.data;
  const openTask = openTaskId ? localTasks?.find((t) => t._id === openTaskId) : null;
  // search | actions | create. A column's "+" goes straight to create mode.
  const [mode, setMode] = useState(columnId && canCreate ? 'create' : 'search');

  // ---- data: the board's own cards answer instantly; the server adds other boards and word-stem matches
  const dq = useDebounced(query.trim(), 120);
  const server = useQuery({
    queryKey: ['search', dq],
    queryFn: () => api.get('/search', { params: { q: dq, limit: 12 } }).then((r) => r.data.results),
    enabled: mode === 'search' && dq.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const activeTarget = mode === 'actions' ? target : null;
  const actionBoardId = activeTarget?.board._id ?? boardId;
  const targetBoardQ = useBoard(activeTarget && activeTarget.board._id !== boardId ? activeTarget.board._id : null);
  const targetBoard = activeTarget ? (activeTarget.board._id === boardId ? board : targetBoardQ.data?.board) : board;
  const targetRole = activeTarget ? (activeTarget.board._id === boardId ? myRole : targetBoardQ.data?.myRole) : myRole;
  const { update, move } = useTaskActions(actionBoardId);

  // ---- rows
  const rows = useMemo(() => {
    if (mode === 'create') return [];
    const q = query.trim();
    const out = [];
    if (mode === 'actions') {
      if (!targetBoard || !activeTarget) return [];
      const cmds = rankCommands(q, taskCommands({ task: activeTarget.task, board: targetBoard, me, role: targetRole }));
      return cmds.map((c) => ({ type: 'cmd', id: `cmd:${c.id}`, cmd: c, group: 'Actions' }));
    }
    const nav = navCommands({ boards: boardsQ.data, boardId, isAdmin: me?.role === 'admin' });
    const open = openTask && board ? taskCommands({ task: openTask, board, me, role: myRole }) : [];
    const openRef = openTask && board ? `${board.key}-${openTask.number}` : '';
    if (!q) {
      if (canCreate) out.push({ type: 'create', id: 'create:new', group: 'Create' });
      for (const c of open) out.push({ type: 'cmd', id: `cmd:${c.id}`, cmd: c, group: `Actions for ${openRef}`, subject: openTask });
      for (const c of nav.slice(0, 12)) out.push({ type: 'cmd', id: `cmd:${c.id}`, cmd: c, group: c.group });
      return out;
    }
    const candidates = [
      ...(localTasks && board ? localTasks.map((t) => ({ task: t, board: { _id: board._id, key: board.key, name: board.name } })) : []),
      ...(server.data || []).map((r) => ({ task: r.task, board: r.board, serverScore: r.score })),
    ];
    const ranked = rankTasks(q, candidates, 8);
    const acts = rankCommands(q, open, 6);
    const navs = rankCommands(
      q,
      [
        ...nav,
        ...(boardId ? [{ id: 'graph', group: 'This board', kind: 'graph', title: 'Show dependency graph', keywords: 'blocked critical path chain deps' }] : []),
      ],
      6,
    );
    if (acts.length) for (const c of acts) out.push({ type: 'cmd', id: `cmd:${c.id}`, cmd: c, group: `Actions for ${openRef}`, subject: openTask });
    for (const r of ranked) out.push(asTargetRow(r.task, r.board));
    for (const c of navs) out.push({ type: 'cmd', id: `cmd:${c.id}`, cmd: c, group: c.group === 'This board' ? 'Go to' : c.group });
    if (canCreate) out.push({ type: 'create', id: 'create:new', group: 'Create' });
    return out;
  }, [mode, query, activeTarget, targetBoard, targetRole, me, boardsQ.data, boardId, openTask, board, myRole, canCreate, localTasks, server.data]);

  // The first row is highlighted whenever the list changes; the arrows move it from there.
  const rowsKey = rows.map((r) => r.id).join('|');
  const highlight = picked.key === rowsKey ? picked.id : (rows[0]?.id ?? '');
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [rowsKey]);

  // ---- running things
  const close = () => onOpenChange(false);
  const gotoTask = (task, b) => {
    close();
    navigate(`/app/b/${b._id}?task=${task._id}`);
  };
  const done = (msg) => {
    toast.success(msg);
    close();
  };

  const runTaskCmd = async (cmd, task, b) => {
    const ref = `${b.key}-${task.number}`;
    const ids = (task.assignees || []).map((a) => a._id ?? a);
    switch (cmd.kind) {
      case 'open':
        return gotoTask(task, b);
      case 'copy':
        try {
          await navigator.clipboard.writeText(`${window.location.origin}/app/b/${b._id}?task=${task._id}`);
          return done(`Link to ${ref} copied`);
        } catch {
          return toast.error('Could not copy. Your browser blocked clipboard access.');
        }
      case 'assign':
        update.mutate({ id: task._id, assignees: [...new Set([...ids, me._id])] });
        return done(`${ref} assigned to you`);
      case 'unassign':
        update.mutate({ id: task._id, assignees: ids.filter((id) => id !== me._id) });
        return done(`You are off ${ref}`);
      case 'priority':
        update.mutate({ id: task._id, priority: cmd.priority });
        return done(`${ref} set to ${PRIORITY[cmd.priority].label.toLowerCase()}`);
      case 'move': {
        const order = await endOrder(qc, b._id, cmd.column);
        move.mutate({ id: task._id, column: cmd.column, order });
        return done(`${ref} moved to ${cmd.title.replace('Move to ', '')}`);
      }
      default:
        return null;
    }
  };

  const run = (row) => {
    if (row.type === 'task') return gotoTask(row.task, row.board);
    if (row.type === 'create') return setMode('create');
    const { cmd } = row;
    if (cmd.kind === 'go') {
      close();
      return navigate(cmd.to);
    }
    if (cmd.kind === 'graph') {
      close();
      return setParams((p) => {
        const n = new URLSearchParams(p);
        n.set('deps', 'graph');
        return n;
      });
    }
    const subject = row.subject ?? activeTarget?.task;
    const b = row.subject ? { _id: board._id, key: board.key } : activeTarget?.board;
    if (subject && b) return runTaskCmd(cmd, subject, b);
    return null;
  };

  const enterActions = (row) => {
    setTarget({ task: row.task, board: row.board });
    setMode('actions');
    setQuery('');
  };
  const backToSearch = () => {
    setMode('search');
    setTarget(null);
    setQuery('');
  };

  const onKeyDown = (e) => {
    if (mode === 'create') return;
    const row = rows.find((r) => r.id === highlight);
    if (e.key === 'Tab') {
      e.preventDefault(); // focus stays in the box; Tab means "actions for this task"
      if (mode === 'search' && row?.type === 'task') enterActions(row);
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && mode === 'search' && canCreate) {
      e.preventDefault();
      setMode('create');
    } else if (e.key === 'Backspace' && !query && mode === 'actions') {
      e.preventDefault();
      backToSearch();
    }
  };

  const grouped = useMemo(() => {
    const groups = [];
    for (const r of rows) {
      const name = r.group ?? 'Tasks';
      const g = groups.find((x) => x.name === name) || groups[groups.push({ name, rows: [] }) - 1];
      g.rows.push(r);
    }
    return groups;
  }, [rows]);

  const trimmed = query.trim();
  const searching = mode === 'search' && trimmed.length >= 2 && server.isFetching && !rows.some((r) => r.type === 'task');

  return (
    <RD.Content
      onEscapeKeyDown={(e) => {
        if (mode === 'actions') {
          e.preventDefault();
          backToSearch();
        }
      }}
      aria-describedby="palette-help"
      className="tf-palette fixed top-[12vh] left-1/2 z-50 w-[min(680px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-sheet shadow-[0_40px_90px_-30px_rgba(23,22,26,0.55)]"
    >
      <RD.Title className="sr-only">{mode === 'create' ? 'Quick add a task' : 'Command palette'}</RD.Title>
      <RD.Description id="palette-help" className="sr-only">
        {mode === 'create'
          ? 'Type a task. Use @ for a person, # for a label, ! for priority, and a day like friday for the due date.'
          : 'Search tasks, press Tab on a task for its actions, or type a command. Enter selects. Control Enter creates a task.'}
      </RD.Description>

      {mode === 'create' && board ? (
        <>
          {/* CreateMode only reads initialText on mount, so the key remounts it with the spoken text. */}
          <CreateMode key={query} board={board} members={members} columnId={columnId} initialText={trimmed} onClose={close} />
          <div className="absolute top-[26px] right-5 z-10">
            <VoiceButton members={members} onText={(t) => setQuery(t)} />
          </div>
        </>
      ) : (
        <Command
          shouldFilter={false}
          loop
          value={highlight}
          onValueChange={(id) => setPicked({ key: rowsKey, id })}
          label="Command palette"
          onKeyDown={onKeyDown}
        >
          <div className="flex items-center gap-3 border-b border-line px-4">
            <Search className="size-[18px] shrink-0 text-muted" aria-hidden />
            {mode === 'actions' && activeTarget && (
              <button
                type="button"
                onClick={backToSearch}
                className="inline-flex h-7 max-w-[45%] shrink-0 items-center gap-1.5 rounded-md bg-panel px-2 text-[12px] font-medium text-ink-2 hover:bg-panel-2"
                aria-label={`Actions for ${activeTarget.board.key}-${activeTarget.task.number}. Press to go back to search`}
              >
                <span className="tabular shrink-0">
                  {activeTarget.board.key}-{activeTarget.task.number}
                </span>
                <span className="truncate">{activeTarget.task.title}</span>
                <X className="size-3 shrink-0 text-muted" aria-hidden />
              </button>
            )}
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              maxLength={80}
              aria-label={mode === 'actions' ? 'Filter actions' : 'Search tasks or type a command'}
              placeholder={mode === 'actions' ? 'Assign, move, set priority…' : 'Search tasks, run an action, go to a board'}
              className="h-14 min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-muted/70"
            />
            <kbd className="hidden h-6 shrink-0 items-center rounded-md border border-line-strong px-1.5 text-[11px] font-medium text-muted sm:inline-flex">
              Esc
            </kbd>
          </div>

          <Command.List ref={listRef} className="max-h-[min(52vh,400px)] overflow-y-auto overscroll-contain p-2">
            {rows.length === 0 && (
              <Command.Empty className="px-3 py-8 text-center text-[14px] text-muted">
                {mode === 'actions' ? 'No action matches that.' : searching ? 'Searching…' : `Nothing matches “${trimmed}”.`}
              </Command.Empty>
            )}
            {grouped.map((g) => (
              <Command.Group key={g.name} heading={g.name} className={GROUP}>
                {g.rows.map((r) => (
                  <Command.Item key={r.id} value={r.id} onSelect={() => run(r)} className={ROW}>
                    <Row row={r} query={trimmed} mode={mode} onActions={enterActions} />
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>

          <div className="flex items-center gap-x-4 gap-y-1 border-t border-line bg-bg px-4 py-2.5 text-[12px] text-muted">
            <Hint k="↑↓">move</Hint>
            <Hint k="↵">select</Hint>
            {mode === 'search' ? <Hint k="Tab">actions for a task</Hint> : <Hint k="Esc">back</Hint>}
            {canCreate && mode === 'search' && (
              <span className="ml-auto hidden sm:inline-flex">
                <Hint k="Ctrl ↵">new task</Hint>
              </span>
            )}
          </div>
        </Command>
      )}
    </RD.Content>
  );
}

function Hint({ k, children }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-surface px-1 text-[11px] font-medium text-ink-2">
        {k}
      </kbd>
      <span className="hidden sm:inline">{children}</span>
    </span>
  );
}

function Row({ row, query, mode, onActions }) {
  if (row.type === 'create') {
    return (
      <>
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-flame-soft text-[#b33a0c]">
          <Plus className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate">
          {query ? (
            <>
              Create task <span className="font-medium">“{query}”</span>
            </>
          ) : (
            'New task'
          )}
        </span>
        <span className="hidden text-[12px] text-muted group-data-[selected=true]/row:inline-flex">
          <CornerDownLeft className="size-3.5" aria-hidden />
        </span>
      </>
    );
  }
  if (row.type === 'task') {
    const { task, board } = row;
    return (
      <>
        <PriorityIcon priority={task.priority} />
        <span className="tabular w-[62px] shrink-0 text-[12px] text-muted">
          {board.key}-{task.number}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{task.title}</span>
        {task.assignees?.[0] && <Avatar user={task.assignees[0]} size={20} />}
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            onActions(row);
          }}
          aria-label={`Actions for ${board.key}-${task.number}`}
          className="hidden h-6 shrink-0 items-center rounded border border-line-strong bg-surface px-1.5 text-[11px] font-medium text-ink-2 max-sm:inline-flex group-data-[selected=true]/row:inline-flex"
        >
          <span className="sm:hidden">Actions</span>
          <span className="max-sm:hidden">Tab</span>
        </button>
      </>
    );
  }
  const { cmd } = row;
  const Icon = cmd.kind === 'go' ? ArrowRight : cmd.kind === 'graph' ? Workflow : cmd.kind === 'copy' || cmd.kind === 'open' ? ArrowRight : Check;
  return (
    <>
      {cmd.kind === 'priority' ? (
        <PriorityIcon priority={cmd.priority} />
      ) : cmd.color ? (
        <span className="size-3 shrink-0 rounded-[3px]" style={{ background: cmd.color }} aria-hidden />
      ) : (
        <Icon className={clsx('size-4 shrink-0', mode === 'actions' ? 'text-ink-2' : 'text-muted')} aria-hidden />
      )}
      <span className="min-w-0 flex-1 truncate">{cmd.title}</span>
    </>
  );
}
