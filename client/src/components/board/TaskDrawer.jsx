import { useEffect, useRef, useState } from 'react';
import * as RD from '@radix-ui/react-dialog';
import * as PO from '@radix-ui/react-popover';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Link2, Paperclip, Plus, Send, Trash2, Upload, X } from 'lucide-react';
import clsx from 'clsx';
import { useBoardCtx } from './BoardLayout';
import { keys, invalidateDerived, upsertTask, useTask, useTaskActions } from '../../hooks/useBoards';
import { sendTyping, sendViewing } from '../../hooks/useLiveSocket';
import { useAuth } from '../../stores/authStore';
import { useLive } from '../../stores/liveStore';
import { api, errorMessage } from '../../lib/api';
import { Avatar } from '../ui/Avatar';
import { Select } from '../ui/Select';
import { Kbd } from '../ui/Kbd';
import { Button, IconButton } from '../ui/Button';
import { ErrorState, Skeleton } from '../ui/States';
import { LabelChip, PriorityIcon } from './TaskBits';
import { DependencyPanel } from '../deps/DependencyPanel';
import { BreakdownPanel } from '../task/BreakdownPanel';
import { PRIORITIES, PRIORITY, ago, firstName } from '../../lib/format';

const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_FILE = 5 * 1024 * 1024;

const toDateInput = (d) => {
  if (!d) return '';
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

const VERB = {
  created: 'created this task',
  moved: 'moved it',
  completed: 'shipped it',
  assigned: 'changed assignees',
  commented: 'commented',
  updated: 'edited it',
  deleted: 'deleted it',
};

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 py-1">
      <span className="text-xs text-ink-3">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function AssigneePicker({ value, members, onChange, disabled }) {
  const chosen = members.filter((m) => value.includes(m._id));
  return (
    <PO.Root>
      <PO.Trigger disabled={disabled} className="flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors [@media(hover:hover)]:hover:bg-hover disabled:hover:bg-transparent" aria-label="Assignees">
        {chosen.length ? chosen.map((m) => (
          <span key={m._id} className="inline-flex h-6 items-center gap-1.5 rounded-full bg-hover-2 pr-2.5 pl-0.5 text-sm font-medium">
            <Avatar user={m} size={20} /> {firstName(m.name)}
          </span>
        )) : <span className="px-1 text-sm text-ink-3">Nobody yet</span>}
      </PO.Trigger>
      <PO.Portal>
        <PO.Content align="start" sideOffset={4} className="rr-pop z-[60] w-64 rounded-xl bg-surface-4 p-1 shadow-pop">
          {members.filter((m) => m.role !== 'viewer').map((m) => {
            const on = value.includes(m._id);
            return (
              <button
                key={m._id}
                type="button"
                onClick={() => onChange(on ? value.filter((x) => x !== m._id) : [...value, m._id])}
                className="flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm transition-colors [@media(hover:hover)]:hover:bg-hover-2 pointer-coarse:h-11"
                aria-pressed={on}
              >
                <Avatar user={m} size={26} />
                <span className="flex-1 truncate">{m.name}</span>
                {on && <Check className="size-4 text-flame-text" />}
              </button>
            );
          })}
        </PO.Content>
      </PO.Portal>
    </PO.Root>
  );
}

// "Kabir is typing…" while someone else writes a comment on this task (fades 3.5 s after their last key).
function useTypers(taskId) {
  const me = useAuth((s) => s.user);
  const typing = useLive((s) => s.typing);
  const [, tick] = useState(0);
  const typers = Object.entries(typing)
    .filter(([uid, t]) => uid !== me?._id && t.taskId === taskId && Date.now() - t.at < 3500)
    .map(([, t]) => t);
  useEffect(() => {
    if (!typers.length) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 700);
    return () => clearInterval(id);
  }, [typers.length]);
  return typers;
}

function TypingNow({ taskId }) {
  const typers = useTypers(taskId);
  return (
    <p className="mt-2 flex h-5 items-center gap-2 text-xs text-ink-3" aria-live="polite">
      {typers.length > 0 && (
        <>
          <span className="tf-dots inline-flex gap-[3px]" aria-hidden><i /><i /><i /></span>
          <span><span className="hue-chip rounded-xs px-1 font-medium" style={{ '--h': typers[0].hue ?? 200 }}>{typers.map((t) => firstName(t.name)).join(', ')}</span> {typers.length > 1 ? 'are' : 'is'} typing…</span>
        </>
      )}
    </p>
  );
}

function Body({ taskId, onClose }) {
  const { board, canEdit, members } = useBoardCtx();
  const qc = useQueryClient();
  const detail = useTask(board._id, taskId);
  const { update, move, removeWithUndo } = useTaskActions(board._id);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [newItem, setNewItem] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [comment, setComment] = useState('');
  const [posting, setPosting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const task = detail.data?.task;

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDesc(task.description || '');
    }
  }, [task?._id, task?.title, task?.description]); // eslint-disable-line react-hooks/exhaustive-deps

  if (detail.isLoading) return <div className="flex flex-col gap-3 p-6" role="status" aria-label="Loading task"><Skeleton className="h-4 w-20" /><Skeleton className="h-8 w-3/4" /><Skeleton className="h-32" /><Skeleton className="h-24" /></div>;
  if (detail.error) return <div className="p-6"><ErrorState message={errorMessage(detail.error)} onRetry={detail.refetch} /></div>;

  const save = (body) => update.mutate({ id: task._id, ...body });
  const column = board.columns.find((c) => c._id === task.column);
  const checklist = task.checklist || [];
  const done = checklist.filter((c) => c.done).length;

  const changeColumn = (col) => {
    const others = qc.getQueryData(keys.tasks(board._id))?.filter((t) => t.column === col) || [];
    const order = others.length ? Math.max(...others.map((t) => t.order)) + 1024 : 1024;
    move.mutate({ id: task._id, column: col, order }, { onSuccess: () => qc.invalidateQueries({ queryKey: keys.task(board._id, task._id) }) });
  };

  const upload = async (file) => {
    if (!FILE_TYPES.includes(file.type)) return toast.error('Attach a JPG, PNG, WEBP or PDF.');
    if (file.size > MAX_FILE) return toast.error('That file is over 5 MB.');
    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const { data } = await api.post(`/boards/${board._id}/tasks/${task._id}/attachments`, body);
      upsertTask(qc, board._id, data.task);
      qc.invalidateQueries({ queryKey: keys.task(board._id, task._id) });
      toast.success('File attached');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const removeFile = async (att) => {
    try {
      const { data } = await api.delete(`/boards/${board._id}/tasks/${task._id}/attachments/${att._id}`);
      upsertTask(qc, board._id, data.task);
      qc.invalidateQueries({ queryKey: keys.task(board._id, task._id) });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const postComment = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setPosting(true);
    try {
      await api.post(`/boards/${board._id}/tasks/${task._id}/comments`, { body: comment.trim() });
      setComment('');
      qc.invalidateQueries({ queryKey: keys.task(board._id, task._id) });
      invalidateDerived(qc, board._id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line-1 px-5 py-2.5">
        <span className="font-mono text-xs text-ink-3 tabular">{board.key}-{task.number}</span>
        <div className="ml-2">
          {canEdit ? (
            <Select size="sm" label="Column" value={task.column} onValueChange={changeColumn} options={board.columns.map((c) => ({ value: c._id, label: c.name }))} className="w-40" />
          ) : (
            <span className="text-sm font-medium">{column?.name}</span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <IconButton
            label="Copy link to this task"
            onClick={() => navigator.clipboard?.writeText(window.location.href).then(() => toast('Link copied'), () => toast.error('Could not copy the link'))}
          >
            <Link2 className="size-4" />
          </IconButton>
          {canEdit && (
            <IconButton label="Delete task" className="[@media(hover:hover)]:hover:text-bad" onClick={() => { removeWithUndo(task, `${board.key}-${task.number}`); onClose(); }}>
              <Trash2 className="size-4" />
            </IconButton>
          )}
          <RD.Close asChild>
            <IconButton label="Close"><X className="size-4" /></IconButton>
          </RD.Close>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-8">
        <label htmlFor="task-title" className="sr-only">Title</label>
        <textarea
          id="task-title"
          rows={1}
          value={title}
          readOnly={!canEdit}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim().length >= 2 && title.trim() !== task.title && save({ title: title.trim() })}
          className="font-display field-sizing-content w-full resize-none rounded-md bg-transparent px-1 py-0.5 -mx-1 text-xl leading-tight font-semibold outline-none transition-shadow duration-150 focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] max-sm:text-[20px]"
        />

        <div className="mt-3 border-y border-line-1 py-2">
          <Row label="Assignees">
            <AssigneePicker value={task.assignees.map((a) => a._id)} members={members} disabled={!canEdit} onChange={(ids) => save({ assignees: ids })} />
          </Row>
          <Row label="Due">
            <input
              type="date"
              aria-label="Due date"
              disabled={!canEdit}
              value={toDateInput(task.due)}
              onChange={(e) => save({ due: e.target.value ? new Date(`${e.target.value}T18:00:00`).toISOString() : null })}
              className="h-8 rounded-md bg-transparent px-1.5 font-mono text-sm text-ink shadow-[0_0_0_1px_transparent] transition-shadow [@media(hover:hover)]:hover:shadow-[0_0_0_1px_var(--line-2)] focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] focus:outline-none pointer-coarse:h-11 max-sm:text-[16px] [color-scheme:inherit]"
            />
          </Row>
          <Row label="Priority">
            {canEdit ? (
              <Select
                size="sm"
                label="Priority"
                value={task.priority}
                onValueChange={(v) => save({ priority: v })}
                options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY[p].label }))}
                className="w-36"
              />
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm"><PriorityIcon priority={task.priority} /> {PRIORITY[task.priority]?.label}</span>
            )}
          </Row>
          <Row label="Labels">
            <div className="flex flex-wrap items-center gap-1.5">
              {task.labels.map((l) => (
                <span key={l} className="inline-flex items-center">
                  <LabelChip label={l} />
                  {canEdit && (
                    <button type="button" onClick={() => save({ labels: task.labels.filter((x) => x !== l) })} className="-ml-1 inline-flex size-5 items-center justify-center rounded-xs text-ink-3 [@media(hover:hover)]:hover:text-ink pointer-coarse:size-11" aria-label={`Remove label ${l}`}>
                      <X className="size-3" />
                    </button>
                  )}
                </span>
              ))}
              {canEdit && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const l = newLabel.trim().toLowerCase().replace(/^#/, '');
                    if (l && !task.labels.includes(l)) save({ labels: [...task.labels, l] });
                    setNewLabel('');
                  }}
                >
                  <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Add label" aria-label="Add label" maxLength={24} className="h-7 w-24 rounded-md bg-transparent px-1.5 text-xs outline-none [@media(hover:hover)]:hover:bg-hover focus:bg-hover-2 max-sm:text-[16px]" />
                </form>
              )}
            </div>
          </Row>
        </div>

        <section className="mt-5" aria-labelledby="desc-h">
          <h3 id="desc-h" className="text-xs font-medium text-ink-3">Description</h3>
          <textarea
            value={desc}
            readOnly={!canEdit}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => desc !== (task.description || '') && save({ description: desc })}
            placeholder={canEdit ? 'What needs doing, and what does done look like?' : 'No description.'}
            rows={4}
            maxLength={5000}
            className="mt-1.5 w-full resize-y rounded-lg bg-surface-2 px-3 py-2.5 text-sm leading-relaxed text-ink shadow-[0_0_0_1px_var(--line-2)] outline-none transition-shadow focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] max-sm:text-[16px]"
          />
        </section>

        <section className="mt-5" aria-labelledby="check-h">
          <div className="flex items-center gap-3">
            <h3 id="check-h" className="text-xs font-medium text-ink-3">Checklist</h3>
            {checklist.length > 0 && (
              <>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hover-2" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={checklist.length} aria-label="Checklist progress">
                  <div className="h-full w-full origin-left rounded-full bg-flame transition-transform duration-200 ease-[var(--ease-out)]" style={{ transform: `scaleX(${done / checklist.length})` }} />
                </div>
                <span className="font-mono text-xs text-ink-3 tabular">{done}/{checklist.length}</span>
              </>
            )}
          </div>
          <ul className="mt-2 flex flex-col">
            {checklist.map((c) => (
              <li key={c._id} className="group flex min-h-9 items-center gap-2.5 rounded-md px-1 [@media(hover:hover)]:hover:bg-hover pointer-coarse:min-h-11">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => save({ checklist: checklist.map((x) => (x._id === c._id ? { ...x, done: !x.done } : x)) })}
                  className={clsx('rr-check inline-flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border', c.done ? 'border-flame bg-flame' : 'border-line-3 bg-surface-3')}
                  aria-label={c.done ? `Untick ${c.text}` : `Tick ${c.text}`}
                  aria-pressed={c.done}
                >
                  {c.done && <Check className="size-3 text-flame-ink" strokeWidth={3.5} />}
                </button>
                <span className={clsx('flex-1 text-sm', c.done && 'text-ink-3 line-through')}>{c.text}</span>
                {canEdit && (
                  <button type="button" onClick={() => save({ checklist: checklist.filter((x) => x._id !== c._id) })} className="inline-flex size-7 items-center justify-center rounded-md text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 hover:text-bad focus:opacity-100 pointer-coarse:size-11 pointer-coarse:opacity-100" aria-label={`Remove ${c.text}`}>
                    <X className="size-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {canEdit && (
            <form
              className="mt-1 flex items-center gap-2 px-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newItem.trim()) return;
                save({ checklist: [...checklist.map(({ _id, text, done: d }) => ({ _id, text, done: d })), { text: newItem.trim(), done: false }] });
                setNewItem('');
              }}
            >
              <Plus className="size-4 text-ink-3" />
              <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add an item" aria-label="Add checklist item" maxLength={200} className="h-9 flex-1 bg-transparent text-sm outline-none max-sm:text-[16px]" />
            </form>
          )}
        </section>

        <BreakdownPanel task={task} boardId={board._id} canEdit={canEdit} />
        <DependencyPanel task={task} boardId={board._id} canEdit={canEdit} />

        <section className="mt-5" aria-labelledby="files-h">
          <div className="flex items-center justify-between">
            <h3 id="files-h" className="text-xs font-medium text-ink-3">Files</h3>
            {canEdit && (
              <>
                <Button size="sm" variant="ghost" loading={uploading} onClick={() => fileRef.current?.click()}>
                  <Upload className="size-3.5" /> Attach
                </Button>
                <input ref={fileRef} type="file" className="sr-only" accept={FILE_TYPES.join(',')} aria-label="Attach a file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
              </>
            )}
          </div>
          {task.attachments.length === 0 ? (
            <p className="mt-1 text-xs text-ink-3">No files yet. JPG, PNG, WEBP or PDF up to 5 MB.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1.5">
              {task.attachments.map((a) => (
                <li key={a._id} className="flex items-center gap-2.5 rounded-lg bg-surface-2 px-3 py-2 shadow-card">
                  {a.type?.startsWith('image/') ? <img src={a.url} alt="" className="size-9 rounded-md object-cover" /> : <Paperclip className="size-4 text-ink-3" />}
                  <a href={a.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">{a.name}</a>
                  <span className="font-mono text-2xs text-ink-3 tabular">{Math.max(1, Math.round((a.size || 0) / 1024))} KB</span>
                  {canEdit && <IconButton label={`Remove ${a.name}`} className="size-7 [@media(hover:hover)]:hover:text-bad" onClick={() => removeFile(a)}><X className="size-3.5" /></IconButton>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-6" aria-labelledby="comments-h">
          <h3 id="comments-h" className="text-xs font-medium text-ink-3">Comments</h3>
          <ul className="mt-2 flex flex-col gap-3">
            {detail.data.comments.map((c) => (
              <li key={c._id} className="flex gap-2.5">
                <Avatar user={c.author} size={28} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm"><span className="font-medium">{c.author?.name}</span> <span className="font-mono text-2xs text-ink-3">{ago(c.createdAt)}</span></p>
                  <p className="mt-0.5 text-sm leading-relaxed whitespace-pre-wrap text-ink-2">
                    {c.body.split(/(@[\p{L}]+)/u).map((part, i) => (part.startsWith('@') ? <span key={i} className="rounded-xs bg-info-soft px-0.5 font-medium text-info">{part}</span> : part))}
                  </p>
                </div>
              </li>
            ))}
            {detail.data.comments.length === 0 && <li className="text-xs text-ink-3">No comments yet. Say what you are stuck on, or what shipped.</li>}
          </ul>
          <TypingNow taskId={task._id} />
        </section>

        {detail.data.activity?.length > 0 && (
          <section className="mt-6" aria-labelledby="act-h">
            <h3 id="act-h" className="text-xs font-medium text-ink-3">History</h3>
            <ul className="relative mt-2 flex flex-col gap-2.5 before:absolute before:top-2 before:bottom-2 before:left-[9px] before:w-px before:bg-line-2">
              {detail.data.activity.map((a) => (
                <li key={a._id} className="relative flex items-center gap-2.5 text-xs text-ink-3">
                  <Avatar user={a.actor} size={20} ring />
                  <span><span className="font-medium text-ink-2">{firstName(a.actor?.name)}</span> {VERB[a.verb] || a.verb} · <span className="font-mono text-2xs">{ago(a.createdAt)}</span></span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {canEdit && (
        <form onSubmit={postComment} className="shrink-0 border-t border-line-1 bg-surface-1 px-5 py-3">
          <div className="flex items-end gap-2 rounded-lg bg-surface-3 p-2 shadow-[0_0_0_1px_var(--line-2)] transition-shadow focus-within:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)]">
            <label htmlFor="comment" className="sr-only">Comment</label>
            <textarea
              id="comment"
              value={comment}
              onChange={(e) => { setComment(e.target.value); sendTyping(board._id, task._id); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) postComment(e); }}
              placeholder="Write a comment. @name to notify someone."
              rows={2}
              maxLength={2000}
              className="min-h-[44px] flex-1 resize-none bg-transparent px-1.5 py-1 text-sm outline-none max-sm:text-[16px]"
            />
            <Button type="submit" size="sm" variant="flame" loading={posting} disabled={!comment.trim()} aria-label="Send comment"><Send className="size-3.5" /></Button>
          </div>
          <p className="mt-1.5 hidden items-center gap-1 text-2xs text-ink-3 sm:flex"><Kbd>mod</Kbd><Kbd>↵</Kbd> to send</p>
        </form>
      )}
    </div>
  );
}

// The task opens in a side sheet over whatever board view you are on; the URL keeps ?task= so it can be shared.
export function TaskDrawer({ taskId, onClose }) {
  const { board } = useBoardCtx();
  useEffect(() => {
    sendViewing(board._id, taskId || null);
    return () => sendViewing(board._id, null);
  }, [board._id, taskId]);

  return (
    <RD.Root open={!!taskId} onOpenChange={(o) => !o && onClose()}>
      <RD.Portal>
        <RD.Overlay className="rr-overlay fixed inset-0 z-40 bg-overlay sm:bg-overlay/50" />
        <RD.Content className="tf-side fixed z-50 flex flex-col outline-none bg-surface-1 shadow-pop max-sm:inset-x-0 max-sm:top-3 max-sm:bottom-0 max-sm:rounded-t-xl sm:inset-y-0 sm:right-0 sm:w-[min(560px,100vw)] sm:border-l sm:border-line-2">
          <div className="mx-auto mt-2 -mb-1 h-1 w-9 shrink-0 rounded-full bg-line-3 sm:hidden" aria-hidden />
          <RD.Title className="sr-only">Task details</RD.Title>
          <RD.Description className="sr-only">Edit the task, its checklist, files and comments.</RD.Description>
          {taskId && <Body taskId={taskId} onClose={onClose} />}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
