import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Mail, Newspaper } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../../lib/api';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { ErrorState, Pill, SkeletonRows } from '../ui/States';

const GROUPS = [
  ['done', 'Done'],
  ['doing', 'Doing'],
  ['blocked', 'Blocked'],
];

// "Standup": what happened on the board in the last 24 hours. Written by AI when the server has a key,
// otherwise built from the activity log. Can be emailed to the person who opened it.
export function StandupDigest({ boardId, onOpenTask }) {
  const [open, setOpen] = useState(false);
  const digest = useQuery({
    queryKey: ['board', boardId, 'standup'],
    queryFn: () => api.get(`/ai/${boardId}/standup`).then((r) => r.data),
    enabled: open,
    staleTime: 60_000,
  });
  const email = useMutation({
    mutationFn: () => api.post(`/ai/${boardId}/standup/email`),
    onSuccess: () => toast.success('Queued. It will reach your inbox shortly.'),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const d = digest.data;
  const empty = d && !d.done.length && !d.doing.length && !d.blocked.length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-[14px] font-medium text-ink transition-colors hover:bg-panel"
      >
        <Newspaper className="size-4" /> Last 24 hours
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="Standup" description="The last 24 hours on this board." className="sm:w-[min(560px,calc(100vw-32px))]">
        {digest.isLoading && <SkeletonRows rows={3} />}
        {digest.error && <ErrorState message={errorMessage(digest.error)} onRetry={digest.refetch} />}
        {d && (
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3">
              <Pill tone={d.ai ? 'flame' : 'neutral'}>{d.ai ? 'Written by AI' : 'From the activity log'}</Pill>
              <Button size="sm" variant="secondary" loading={email.isPending} onClick={() => email.mutate()}>
                <Mail className="size-3.5" /> Email me this
              </Button>
            </div>
            {empty && <p className="rounded-[var(--radius)] border border-dashed border-line-strong px-4 py-5 text-sm text-muted">Nothing moved in the last 24 hours. Move a card and it shows up here.</p>}
            {GROUPS.map(([key, title]) => (
              <section key={key} aria-labelledby={`su-${key}`}>
                <h3 id={`su-${key}`}className="flex items-baseline gap-2 text-[13px] font-semibold">
                  {title} <span className="tabular font-normal text-muted">{d[key].length}</span>
                </h3>
                {d[key].length === 0 ? (
                  <p className="mt-1 text-[13px] text-muted">None.</p>
                ) : (
                  <ul className="mt-1 flex flex-col">
                    {d[key].map((item) => (
                      <li key={item.taskId}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onOpenTask?.(item.taskId);
                          }}
                          className="flex w-full items-baseline gap-2 rounded-lg px-1 py-1.5 text-left hover:bg-panel"
                        >
                          <span className="tabular shrink-0 text-[12px] text-muted">{item.key}</span>
                          <span className="min-w-0 flex-1 text-[14px]">
                            <span className="font-medium">{item.title}</span>
                            {item.text && <span className="text-muted"> · {item.text}</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </Dialog>
    </>
  );
}
