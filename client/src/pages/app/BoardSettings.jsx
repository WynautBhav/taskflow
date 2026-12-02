import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { useBoardCtx } from '../../components/board/BoardLayout';
import { columnColor } from '../../components/board/FlowStrip';
import { Avatar } from '../../components/ui/Avatar';
import { Button, IconButton } from '../../components/ui/Button';
import { GithubPanel } from '../../components/board/GithubPanel';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Input } from '../../components/ui/Field';
import { Select } from '../../components/ui/Select';
import { EmptyState, ErrorState, Pill } from '../../components/ui/States';
import { keys, useBoardMutation } from '../../hooks/useBoards';
import { api } from '../../lib/api';
import { useAuth } from '../../stores/authStore';
import { boardSwatches } from '../../components/ui/swatches';

const COLOR_NAME = ['Flame', 'Grey', 'Blue', 'Green', 'Violet', 'Amber'];
const LIMITS = Array.from({ length: 21 }, (_, n) => ({ value: String(n), label: n === 0 ? 'None' : String(n) }));
const ROLE_OPTIONS = [{ value: 'editor', label: 'Editor' }, { value: 'viewer', label: 'Viewer' }];
const ROLE_LABEL = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

function Section({ title, description, children }) {
  return (
    <section className="grid gap-4 border-t border-line-1 py-8 first:border-t-0 first:pt-2 md:grid-cols-[240px_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="text-base font-medium">{title}</h2>
        {description && <p className="mt-1 text-sm text-ink-3">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

// Asks first. `children` can hold a field the person must fill in before the button works.
function Confirm({ open, onOpenChange, title, description, confirmLabel, onConfirm, loading, disabled, children }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <div className="flex flex-col gap-4">
        {children}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="danger" loading={loading} disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function InviteCode({ board, isOwner, canEdit }) {
  const [copied, setCopied] = useState(false);
  const rotate = useBoardMutation(board._id, () => api.post(`/boards/${board._id}/invite/rotate`).then((r) => r.data), {
    success: 'New code ready. The old one no longer works.',
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(board.inviteCode);
      setCopied(true);
      toast.success('Code copied');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy. Select the code and copy it by hand.');
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-surface-2 p-5 shadow-card">
      <div>
        <p className="font-mono text-3xl leading-none font-medium tracking-[0.18em] select-all">{board.inviteCode || '------'}</p>
        <p className="mt-2 text-sm text-ink-3">Anyone with this code joins as an editor.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={copy} disabled={!board.inviteCode}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy'}
        </Button>
        {isOwner && (
          <Button variant="ghost" loading={rotate.isPending} onClick={() => rotate.mutate()}>
            <RefreshCw className="size-4" /> New code
          </Button>
        )}
      </div>
      {!canEdit && !board.inviteCode && <p className="w-full text-sm text-ink-3">Ask the owner for the invite code.</p>}
    </div>
  );
}

function Members({ board, members, isOwner, meId }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [removing, setRemoving] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const changeRole = useBoardMutation(board._id, ({ id, role }) => api.patch(`/boards/${board._id}/members/${id}`, { role }).then((r) => r.data), {
    success: (_d, v) => `Role changed to ${ROLE_LABEL[v.role].toLowerCase()}`,
  });
  const remove = useBoardMutation(board._id, (id) => api.delete(`/boards/${board._id}/members/${id}`).then((r) => r.data), {
    success: 'Member removed',
    onSuccess: () => setRemoving(null),
  });
  const leave = useBoardMutation(board._id, () => api.delete(`/boards/${board._id}/members/${meId}`).then((r) => r.data), {
    success: 'You left the board',
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.board(board._id) });
      navigate('/app', { replace: true });
    },
  });

  return (
    <>
      {!members.length && <EmptyState art="people" title="Invite your team">Members who join with the code show up here.</EmptyState>}
      {members.length > 0 && <ul className="divide-y divide-line-1 overflow-hidden rounded-xl bg-surface-1 shadow-[0_0_0_1px_var(--line-1)]">
        {members.map((m) => {
          const me = m._id === meId;
          return (
            <li key={m._id} className="flex min-h-14 flex-wrap items-center gap-3 px-4 py-2">
              <Avatar user={m} size={28} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.name}{me && <span className="ml-1.5 text-xs font-normal text-ink-3">You</span>}</p>
                <p className="truncate text-xs text-ink-3">{m.email}</p>
              </div>
              {isOwner && m.role !== 'owner' ? (
                <Select size="sm" label={`Role for ${m.name}`} value={m.role} onValueChange={(role) => changeRole.mutate({ id: m._id, role })} options={ROLE_OPTIONS} className="w-28" />
              ) : (
                <Pill tone={m.role === 'owner' ? 'flame' : 'neutral'}>{ROLE_LABEL[m.role] || m.role}</Pill>
              )}
              {isOwner && m.role !== 'owner' && <IconButton label={`Remove ${m.name}`} onClick={() => setRemoving(m)} className="[@media(hover:hover)]:hover:text-bad"><Trash2 className="size-4" /></IconButton>}
              {me && m.role !== 'owner' && <Button variant="ghost" size="sm" className="text-bad" onClick={() => setLeaving(true)}>Leave board</Button>}
            </li>
          );
        })}
      </ul>}
      <Confirm open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title={`Remove ${removing?.name || ''}?`} description="They lose access to this board. Their tasks stay, with no assignee." confirmLabel="Remove" loading={remove.isPending} onConfirm={() => remove.mutate(removing._id)} />
      <Confirm open={leaving} onOpenChange={setLeaving} title="Leave this board?" description="You will need a new invite code to come back." confirmLabel="Leave board" loading={leave.isPending} onConfirm={() => leave.mutate()} />
    </>
  );
}

function ColumnRow({ column, columns, count, countsReady, canEdit, onRename, onLimit, onDelete, busy }) {
  const [name, setName] = useState(column.name);
  useEffect(() => setName(column.name), [column.name]);
  const commit = () => {
    const next = name.trim();
    if (!next) return setName(column.name);
    if (next !== column.name) onRename(column._id, next);
  };
  const last = columns.length <= 1;
  const reason = column.isDone ? 'The shipped column stays' : !countsReady ? 'Counting its tasks' : count > 0 ? 'Move its tasks first' : last ? 'A board needs one column' : `Delete ${column.name}`;
  const limit = column.wipLimit || 0;
  const limitOptions = LIMITS.some((o) => o.value === String(limit)) ? LIMITS : [...LIMITS, { value: String(limit), label: String(limit) }];
  return (
    <li className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
      <span className="size-2 shrink-0 rounded-full" style={{ background: columnColor(columns, column) }} aria-hidden />
      {canEdit ? (
        <input
          value={name}
          maxLength={40}
          aria-label={`Rename column ${column.name}`}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setName(column.name);
          }}
          className="h-8 min-w-[9rem] flex-1 rounded-md bg-transparent px-2 text-sm font-medium text-ink transition-[box-shadow,background-color] duration-150 pointer-coarse:min-h-11 max-sm:text-[16px] focus:bg-surface-3 focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] focus:outline-none [@media(hover:hover)]:hover:shadow-[0_0_0_1px_var(--line-2)]"
        />
      ) : (
        <span className="min-w-[9rem] flex-1 truncate px-2 text-sm font-medium">{column.name}</span>
      )}
      {column.isDone && <Pill tone="flame">Shipped column</Pill>}
      {!column.isDone && (canEdit || column.wipLimit > 0) && (
        <div className="flex items-center gap-1.5 text-xs text-ink-3" title="Work limit: how many tasks can sit here at once. None means no limit.">
          <span aria-hidden>Limit</span>
          {canEdit ? (
            <Select size="sm" label={`Work limit for ${column.name}`} value={String(limit)} onValueChange={(v) => onLimit(column._id, Number(v))} options={limitOptions} className="w-[88px] pointer-coarse:min-h-11" />
          ) : (
            <span className="font-mono text-ink tabular">{column.wipLimit}</span>
          )}
        </div>
      )}
      <span className="w-14 text-right font-mono text-xs text-ink-3 tabular">{countsReady ? <>{count} {count === 1 ? 'task' : 'tasks'}</> : '-'}</span>
      {canEdit && (
        <IconButton label={reason} disabled={column.isDone || !countsReady || count > 0 || last || busy} onClick={() => onDelete(column)} className="disabled:opacity-35 disabled:hover:bg-transparent">
          <Trash2 className="size-4" />
        </IconButton>
      )}
    </li>
  );
}

function Columns({ board, canEdit, tasks }) {
  const [newName, setNewName] = useState('');
  const base = `/boards/${board._id}/columns`;
  const add = useBoardMutation(board._id, (name) => api.post(base, { name }).then((r) => r.data), { success: 'Column added', onSuccess: () => setNewName('') });
  const rename = useBoardMutation(board._id, ({ id, name }) => api.patch(`${base}/${id}`, { name }).then((r) => r.data), { success: 'Column renamed' });
  const del = useBoardMutation(board._id, (id) => api.delete(`${base}/${id}`).then((r) => r.data), { success: 'Column deleted' });
  const limit = useBoardMutation(board._id, ({ id, wipLimit }) => api.patch(`${base}/${id}`, { wipLimit }).then((r) => r.data), { success: 'Work limit saved' });
  const counts = {};
  (tasks.data || []).forEach((t) => { counts[t.column] = (counts[t.column] || 0) + 1; });
  // A column can only be deleted once we know it is empty.
  const countsReady = !!tasks.data;

  return (
    <>
      {tasks.error && <ErrorState message="Task counts did not load, so columns cannot be deleted yet." onRetry={tasks.refetch} className="mb-3 py-5" />}
      {board.columns.length === 0 ? (
        <EmptyState art="lane" title="Add the first column">Tasks move through columns, left to right.</EmptyState>
      ) : (
        <ul className="divide-y divide-line-1 overflow-hidden rounded-xl bg-surface-1 shadow-[0_0_0_1px_var(--line-1)]">
          {board.columns.map((c) => (
            <ColumnRow key={c._id} column={c} columns={board.columns} count={counts[c._id] || 0} countsReady={countsReady} canEdit={canEdit} busy={del.isPending} onRename={(id, name) => rename.mutate({ id, name })} onLimit={(id, wipLimit) => limit.mutate({ id, wipLimit })} onDelete={(col) => del.mutate(col._id)} />
          ))}
        </ul>
      )}
      {canEdit && (
        <form
          className="mt-3 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) add.mutate(newName.trim());
          }}
        >
          <Field label="Add a column" className="max-w-xs flex-1">
            {(a) => <Input {...a} value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} placeholder="Testing" />}
          </Field>
          <Button type="submit" variant="secondary" loading={add.isPending} disabled={!newName.trim()} className="h-10 pointer-coarse:min-h-11">Add</Button>
        </form>
      )}
    </>
  );
}

function Details({ board, isOwner }) {
  const [name, setName] = useState(board.name);
  const [color, setColor] = useState(board.color);
  useEffect(() => { setName(board.name); setColor(board.color); }, [board.name, board.color]);
  const save = useBoardMutation(board._id, (body) => api.patch(`/boards/${board._id}`, body).then((r) => r.data), { success: 'Board saved' });
  const clean = name.trim();
  const dirty = clean !== board.name || color !== board.color;

  if (!isOwner) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-surface-1 px-4 py-3 shadow-[0_0_0_1px_var(--line-1)]">
        <span className="size-3 shrink-0 rounded-[4px]" style={{ background: board.color }} aria-hidden />
        <p className="min-w-0 truncate text-sm font-medium">{board.name}</p>
        <span className="font-mono text-xs text-ink-3">{board.key}</span>
      </div>
    );
  }
  return (
    <form
      className="flex max-w-md flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean.length >= 2 && dirty) save.mutate({ name: clean, color });
      }}
    >
      <Field label="Name" hint={`Key ${board.key} cannot be changed.`} error={clean.length < 2 ? 'At least 2 characters' : undefined}>
        {(a) => <Input {...a} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <fieldset>
        <legend className="text-sm font-medium text-ink-2">Colour</legend>
        <div className="mt-2 flex gap-2">
          {boardSwatches().map((c, i) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Colour ${COLOR_NAME[i]}`}
              aria-pressed={color === c}
              className="size-7 rounded-md transition-[transform,box-shadow] duration-150 ease-[var(--ease-out)] active:scale-90 pointer-coarse:size-11"
              style={{ background: c, boxShadow: color === c ? `0 0 0 2px var(--canvas), 0 0 0 4px ${c}` : 'inset 0 0 0 1px var(--highlight)' }}
            />
          ))}
        </div>
      </fieldset>
      <div>
        <Button type="submit" loading={save.isPending} disabled={!dirty || clean.length < 2}>Save changes</Button>
      </div>
    </form>
  );
}

function DeleteBoard({ board }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const del = useBoardMutation(board._id, () => api.delete(`/boards/${board._id}`), {
    success: 'Board deleted',
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.board(board._id) });
      navigate('/app', { replace: true });
    },
  });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl p-4 shadow-[0_0_0_1px_color-mix(in_srgb,var(--bad)_35%,transparent)]">
        <p className="max-w-md text-sm text-ink-2">
          Deletes <b className="font-medium text-ink">{board.name}</b> with all its tasks, comments and activity. This cannot be undone.
        </p>
        <Button variant="danger" onClick={() => { setTyped(''); setOpen(true); }}>Delete board</Button>
      </div>
      <Confirm
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${board.name}?`}
        description="Everyone on the board loses it straight away."
        confirmLabel="Delete forever"
        loading={del.isPending}
        disabled={typed.trim().toUpperCase() !== board.key}
        onConfirm={() => del.mutate()}
      >
        <Field label={`Type ${board.key} to confirm`}>
          {(a) => <Input {...a} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />}
        </Field>
      </Confirm>
    </>
  );
}

export default function BoardSettings() {
  const { board, myRole, canEdit, members, tasks } = useBoardCtx();
  const me = useAuth((s) => s.user);
  const isOwner = myRole === 'owner';

  return (
    <div className="mx-auto w-full max-w-[980px] px-4 py-6 sm:px-6">
      {!canEdit && <p className="mb-6 rounded-lg bg-hover px-4 py-2.5 text-sm text-ink-2">You can look but not change anything here. Ask the owner for editor access.</p>}
      <Section title="Invite code" description="Share it so people can join from All boards.">
        <InviteCode board={board} isOwner={isOwner} canEdit={canEdit} />
      </Section>
      <Section title="Members" description={`${members.length} ${members.length === 1 ? 'person' : 'people'} on this board.`}>
        <Members board={board} members={members} isOwner={isOwner} meId={me?._id} />
      </Section>
      <Section title="Columns" description="The steps a task moves through. Shipped tasks sit in the last column marked as shipped.">
        <Columns board={board} canEdit={canEdit} tasks={tasks} />
      </Section>
      <Section title="Board details">
        <Details board={board} isOwner={isOwner} />
      </Section>
      {isOwner && (
        <Section title="GitHub" description="Close cards from commits.">
          <GithubPanel boardId={board._id} />
        </Section>
      )}
      {isOwner && (
        <Section title="Delete board" description="Only the owner can do this.">
          <DeleteBoard board={board} />
        </Section>
      )}
    </div>
  );
}
