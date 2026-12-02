import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, Plus } from 'lucide-react';
import clsx from 'clsx';
import { useBoards, keys } from '../../hooks/useBoards';
import { api, errorMessage } from '../../lib/api';
import { Dialog } from '../../components/ui/Dialog';
import { Field, Input } from '../../components/ui/Field';
import { Button } from '../../components/ui/Button';
import { AvatarStack } from '../../components/ui/Avatar';
import { boardSwatches as swatches } from '../../components/ui/swatches';
import { Illustration } from '../../components/ui/Illustration';
import { ErrorState, Skeleton } from '../../components/ui/States';
import { columnColor } from '../../components/board/FlowStrip';

const createSchema = z.object({
  name: z.string().trim().min(2, 'Name the board (2+ characters)').max(60),
  key: z.string().trim().regex(/^[A-Za-z]{2,5}$/, '2 to 5 letters, like WEB'),
});
const joinSchema = z.object({ inviteCode: z.string().trim().length(6, 'Invite codes have 6 characters') });

const suggest = (name = '') => name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 4).toUpperCase() || name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();

// One create form, used inside the dialog and inline on the empty page.
function CreateBoardForm({ onDone, autoFocus = false, submitLabel = 'Create board' }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [colors] = useState(swatches);
  const [color, setColor] = useState(colors[0]);
  const { register, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(createSchema), defaultValues: { name: '', key: '' } });
  const name = watch('name');
  const keyNow = watch('key');
  useEffect(() => {
    // Suggest a key from the name until the person types their own.
    if (!keyNow || keyNow === suggest(name.slice(0, -1))) setValue('key', suggest(name));
  }, [name]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = async (v) => {
    try {
      const { data } = await api.post('/boards', { name: v.name, key: v.key.toUpperCase(), color });
      qc.invalidateQueries({ queryKey: keys.boards });
      onDone?.();
      navigate(`/app/b/${data.board._id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Board name" error={errors.name?.message}>{(a) => <Input {...a} autoFocus={autoFocus} placeholder="Capstone project" autoComplete="off" {...register('name')} />}</Field>
        <Field label="Key" hint="Like WEB-12" error={errors.key?.message}>{(a) => <Input {...a} className="font-mono uppercase" maxLength={5} autoComplete="off" {...register('key')} />}</Field>
      </div>
      <fieldset>
        <legend className="text-sm font-medium text-ink-2">Colour</legend>
        <div className="mt-2 flex gap-2.5">
          {colors.map((c, i) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className="size-6 rounded-md transition-[transform,box-shadow] duration-150 ease-[var(--ease-out)] active:scale-90 pointer-coarse:size-9"
              style={{ background: c, boxShadow: color === c ? `0 0 0 2px var(--surface-4), 0 0 0 4px ${c}` : undefined }}
              aria-label={`Colour ${i + 1}`}
              aria-pressed={color === c}
            />
          ))}
        </div>
      </fieldset>
      <Button type="submit" loading={isSubmitting} variant="flame" className="self-start">{submitLabel}</Button>
    </form>
  );
}

function CreateBoard({ open, onOpenChange }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New board" description="You become its owner and get an invite code to share.">
      {open && <CreateBoardForm onDone={() => onOpenChange(false)} autoFocus />}
    </Dialog>
  );
}

function JoinBoard({ className }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(joinSchema) });
  const join = useMutation({
    mutationFn: (v) => api.post('/boards/join', { inviteCode: v.inviteCode.toUpperCase() }).then((r) => r.data.board),
    onSuccess: (b) => {
      qc.invalidateQueries({ queryKey: keys.boards });
      reset();
      toast.success(`You joined ${b.name}`);
      navigate(`/app/b/${b._id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <form noValidate onSubmit={handleSubmit((v) => join.mutate(v))} className={clsx('flex items-start gap-2', className)}>
      <Field label="Join with a code" error={errors.inviteCode?.message}>
        {(a) => <Input {...a} placeholder="6 characters" maxLength={6} autoComplete="off" className="w-36 font-mono uppercase tracking-[0.15em]" {...register('inviteCode')} />}
      </Field>
      <Button type="submit" variant="secondary" loading={join.isPending} className="mt-[26px]">Join</Button>
    </form>
  );
}

// First run: the whole page is one invitation. Create inline, or join with a code. Nothing is faked.
function FirstBoard() {
  return (
    <section className="grid overflow-hidden rounded-xl bg-surface-1 shadow-[0_0_0_1px_var(--line-2)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]" aria-labelledby="first-h">
      <div className="p-6 sm:p-10">
        <h1 id="first-h" className="font-display text-4xl leading-[1.05] font-semibold tracking-[-0.035em]">
          Create your <span className="font-serif text-[1.12em] font-normal text-flame-text italic">first</span> board
        </h1>
        <p className="mt-3 max-w-[44ch] text-base text-ink-3">A board holds your team's tasks in lanes. Name it, and everyone you invite sees it move live.</p>
        <div className="mt-7 max-w-md">
          <CreateBoardForm autoFocus submitLabel="Create board" />
        </div>
        <div className="my-7 flex max-w-md items-center gap-3 text-xs text-ink-3" aria-hidden>
          <span className="h-px flex-1 bg-line-2" /> or <span className="h-px flex-1 bg-line-2" />
        </div>
        <JoinBoard />
        <p className="mt-2 text-xs text-ink-3">Someone already has a board? Ask them for its 6 character invite code.</p>
      </div>
      <div className="tf-canvas relative hidden items-center justify-center border-l border-line-1 bg-canvas lg:flex" aria-hidden>
        <div className="tf-vignette absolute inset-0" />
        <Illustration kind="board" size={340} className="relative" />
      </div>
    </section>
  );
}

// A board's cover: its real lanes, drawn small, with the Done lane filling as work ships.
function Cover({ board, pct }) {
  const cols = board.columns || [];
  return (
    <div className="flex h-[88px] items-stretch gap-1.5 rounded-lg bg-canvas p-2 shadow-[inset_0_0_0_1px_var(--line-1)]" aria-hidden>
      {cols.map((c) => (
        <span key={c._id} className="relative flex flex-1 flex-col justify-end overflow-hidden rounded-md bg-surface-1 shadow-[inset_0_0_0_1px_var(--line-2)]">
          <span className="absolute inset-x-1.5 top-1.5 h-1 rounded-full" style={{ background: columnColor(cols, c), opacity: 0.85 }} />
          {c.isDone && pct > 0 && <span className="w-full rounded-[inherit] bg-good-soft" style={{ height: `${Math.max(12, pct)}%` }} />}
        </span>
      ))}
    </div>
  );
}

export default function Home() {
  const { data: boards, isLoading, error, refetch } = useBoards();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(params.get('new') === '1');
  useEffect(() => {
    if (params.get('new') === '1') {
      setCreating(true);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const empty = !isLoading && !error && boards?.length === 0;
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:py-10">
      {!empty && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div>
            <h1 className="font-display text-2xl font-semibold">Boards</h1>
            <p className="mt-1 font-mono text-xs text-ink-3">{boards ? `${boards.length} ${boards.length === 1 ? 'board' : 'boards'} · ${boards.reduce((n, b) => n + b.taskCount - b.doneCount, 0)} open tasks` : ' '}</p>
          </div>
          <div className="flex flex-wrap items-end gap-4 max-sm:w-full">
            <JoinBoard />
            <Button onClick={() => setCreating(true)} variant="flame" className="mb-px max-sm:order-first max-sm:w-full"><Plus className="size-4" /> New board</Button>
          </div>
        </div>
      )}

      <div className={empty ? '' : 'mt-8'}>
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading boards">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="rounded-xl bg-surface-2 p-3 shadow-card" aria-hidden>
                <Skeleton className="h-[88px] rounded-lg" />
                <Skeleton className="mt-4 h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-1/3" />
                <Skeleton className="mt-6 h-6 w-24 rounded-full" />
              </div>
            ))}
          </div>
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={refetch} />
        ) : empty ? (
          <FirstBoard />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {boards.map((b) => {
              const pct = b.taskCount ? Math.round((b.doneCount / b.taskCount) * 100) : 0;
              return (
                <li key={b._id}>
                  <Link to={`/app/b/${b._id}`} className="tf-lift group flex h-full flex-col rounded-xl bg-surface-2 p-3 shadow-card [@media(hover:hover)]:hover:shadow-card-hover active:scale-[0.99]">
                    <Cover board={b} pct={pct} />
                    <div className="flex items-center gap-2 px-1 pt-4 font-mono text-xs text-ink-3">
                      <span className="size-2.5 rounded-[3px]" style={{ background: b.color }} aria-hidden />
                      {b.key} · {b.myRole}
                    </div>
                    <p className="font-display mt-1 px-1 text-lg leading-snug font-medium">{b.name}</p>
                    <div className="mt-auto flex items-center justify-between px-1 pt-5 pb-1">
                      <AvatarStack users={b.members.map((m) => m.user)} size={22} />
                      <span className="inline-flex items-center gap-2 font-mono text-xs text-ink-3 tabular">
                        {b.taskCount - b.doneCount} open · {pct}% shipped
                        <ArrowRight className="size-3.5 transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <CreateBoard open={creating} onOpenChange={setCreating} />
    </div>
  );
}
