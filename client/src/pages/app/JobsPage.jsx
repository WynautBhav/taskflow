import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import { toast } from 'sonner';
import { api, errorMessage } from '../../lib/api';
import { getSocket } from '../../lib/socket';
import { ago } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { ErrorState, Pill, SkeletonRows } from '../../components/ui/States';

const KEY = ['admin', 'jobs'];
const STATES = ['waiting', 'active', 'delayed', 'completed', 'failed'];
const TONE = { waiting: 'neutral', active: 'flame', delayed: 'warn', completed: 'good', failed: 'bad' };
const TITLE = { mail: 'Mail', digest: 'Digest', ai: 'AI', export: 'Export' };
const SENTENCE = { waiting: 'Waiting', active: 'Running', delayed: 'Retrying', completed: 'Done', failed: 'Failed' };

// Seconds until `at`, re-rendered every second while something is waiting for its retry.
function useCountdown(active) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
  return (at) => Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

function JobRow({ queue, job, left, onRetry, retrying }) {
  const detail =
    job.state === 'delayed' ? `Attempt ${job.attemptsMade} failed${job.failedReason ? `: ${job.failedReason}` : ''}. Next try in ${left(job.nextRunAt)}s.`
    : job.state === 'failed' ? job.failedReason || 'Failed'
    : job.state === 'active' ? `Attempt ${job.attemptsMade + 1} of ${job.attempts}`
    : '';
  return (
    <li className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1 border-t border-line px-4 py-3 sm:grid-cols-[minmax(0,1.2fr)_110px_80px_minmax(0,2fr)_96px_80px]">
      <div className="min-w-0">
        <p className="truncate text-[14px] font-medium">{job.label || job.name}</p>
        <p className="truncate text-[12px] text-muted">{job.name} · #{job.id}</p>
      </div>
      <div className="justify-self-end sm:justify-self-start"><Pill tone={TONE[job.state]}>{SENTENCE[job.state]}</Pill></div>
      <p className="tabular text-[13px] text-muted sm:self-center" aria-label={`Attempt ${job.attemptsMade} of ${job.attempts}`}>
        <span className="sm:hidden">Attempts </span>{job.attemptsMade}/{job.attempts}
      </p>
      <p className={clsx('col-span-2 min-w-0 text-[13px] break-words sm:col-span-1 sm:self-center', job.state === 'failed' ? 'text-bad' : 'text-muted')}>{detail}</p>
      <p className="text-[12px] text-muted sm:self-center">{ago(job.timestamp)}</p>
      <div className="justify-self-end sm:self-center">
        {job.state === 'failed' && (
          <Button size="sm" variant="secondary" loading={retrying} onClick={() => onRetry(queue, job.id)} aria-label={`Retry job ${job.id} in ${queue}`}>
            <RotateCcw className="size-3.5" /> Retry
          </Button>
        )}
      </div>
    </li>
  );
}

// Admin console for the background queues: counts, recent jobs, live updates and a retry button.
export default function JobsPage() {
  const qc = useQueryClient();
  const jobs = useQuery({ queryKey: KEY, queryFn: () => api.get('/admin/jobs').then((r) => r.data), refetchInterval: 15000 });
  const retry = useMutation({
    mutationFn: ({ queue, id }) => api.post(`/admin/jobs/${queue}/${id}/retry`),
    onSuccess: () => {
      toast.success('Job queued again');
      qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Live: the server pushes `job:update`; refetch (at most once a second) instead of patching by hand.
  const timer = useRef(null);
  useEffect(() => {
    let socket;
    let cancelled = false;
    const onUpdate = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => qc.invalidateQueries({ queryKey: KEY }), 400);
    };
    getSocket().then((s) => {
      if (cancelled) return;
      socket = s;
      s.on('job:update', onUpdate);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
      socket?.off('job:update', onUpdate);
    };
  }, [qc]);

  const anyDelayed = !!jobs.data?.queues.some((q) => q.jobs.some((j) => j.state === 'delayed'));
  const left = useCountdown(anyDelayed);

  return (
    <div className="px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[clamp(1.25rem,1.1rem+0.6vw,1.6rem)] font-semibold">Jobs</h2>
          <p className="mt-1 text-sm text-muted">
            Work that runs behind the scenes. Each job is tried 3 times, waiting longer after every failure.
            {jobs.data && <> Running on {jobs.data.mode === 'redis' ? 'Redis (BullMQ)' : 'the in-process runner, so jobs are lost on restart'}.</>}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => jobs.refetch()} loading={jobs.isFetching && !jobs.isLoading}>
          <RefreshCw className="size-3.5" /> Refresh
        </Button>
      </div>

      {jobs.isLoading && <SkeletonRows rows={4} className="mt-5" />}
      {jobs.error && <ErrorState className="mt-5" message={errorMessage(jobs.error)} onRetry={jobs.refetch} />}
      <div className="mt-5 flex flex-col gap-5">
        {jobs.data?.queues.map((q) => (
          <section key={q.name} aria-labelledby={`q-${q.name}`} className="overflow-hidden rounded-[var(--radius)] border border-line bg-surface">
            <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <h3 id={`q-${q.name}`} className="font-display text-[17px] font-semibold">{TITLE[q.name] || q.name}</h3>
              <ul className="flex flex-wrap gap-1.5" aria-label={`${q.name} counts`}>
                {STATES.map((s) => (
                  <li key={s}><Pill tone={q.counts[s] ? TONE[s] : 'neutral'} className={clsx(!q.counts[s] && 'opacity-60')}>{SENTENCE[s]} <span className="tabular ml-1">{q.counts[s]}</span></Pill></li>
                ))}
              </ul>
            </header>
            {q.jobs.length === 0 ? (
              <p className="border-t border-dashed border-line-strong px-4 py-5 text-sm text-muted">No jobs yet. They appear here the moment one is queued.</p>
            ) : (
              <ul>
                {q.jobs.map((job) => (
                  <JobRow key={job.id} queue={q.name} job={job} left={left} onRetry={(queue, id) => retry.mutate({ queue, id })} retrying={retry.isPending && retry.variables?.id === job.id && retry.variables?.queue === q.name} />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
