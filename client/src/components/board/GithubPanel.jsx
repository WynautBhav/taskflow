import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Copy, KeyRound } from 'lucide-react';
import { Button } from '../ui/Button';
import { ErrorState, Pill, Skeleton } from '../ui/States';
import { api } from '../../lib/api';

const apiOrigin = () => {
  try {
    return import.meta.env.VITE_API_URL ? new URL(import.meta.env.VITE_API_URL).origin : location.origin;
  } catch {
    return location.origin;
  }
};

function CopyField({ label, value, mono = true }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy. Select the text and copy it by hand.');
    }
  };
  return (
    <div>
      <p className="text-sm font-medium text-ink-2">{label}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <code className={`min-h-9 min-w-0 flex-1 rounded-md bg-surface-2 px-3 py-2 text-sm break-all select-all shadow-[0_0_0_1px_var(--line-1)] ${mono ? 'font-mono' : ''}`}>{value}</code>
        <Button variant="secondary" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

export function GithubPanel({ boardId }) {
  const qc = useQueryClient();
  const [secret, setSecret] = useState(null);
  const key = ['github', boardId];
  const config = useQuery({ queryKey: key, queryFn: () => api.get(`/github/${boardId}/config`).then((r) => r.data), enabled: !!boardId });
  const make = useMutation({
    mutationFn: () => api.post(`/github/${boardId}/secret`).then((r) => r.data),
    onSuccess: (d) => {
      setSecret(d.secret);
      qc.invalidateQueries({ queryKey: key });
    },
    onError: () => toast.error('Could not create a secret. Try again.'),
  });

  if (config.isPending) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (config.error) return <ErrorState message="GitHub settings did not load." onRetry={config.refetch} className="py-5" />;

  const { connected, webhookPath } = config.data;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">Commits that say “fixes KEY-12” move that card to Done.</p>
        <Pill tone={connected ? 'good' : 'neutral'}>{connected ? 'Connected' : 'Not connected'}</Pill>
      </div>
      <CopyField label="Payload URL" value={`${apiOrigin()}${webhookPath}`} />
      <p className="text-sm text-ink-3">Content type: <span className="font-mono text-ink">application/json</span></p>
      <div>
        <Button variant="secondary" loading={make.isPending} onClick={() => make.mutate()}>
          <KeyRound className="size-4" /> {connected || secret ? 'New secret' : 'Create secret'}
        </Button>
      </div>
      {secret && (
        <div className="flex flex-col gap-2" role="status">
          <CopyField label="Secret" value={secret} />
          <p className="text-sm text-ink-3">Copy it now; it won't be shown again.</p>
        </div>
      )}
      <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-2">
        <li>In your GitHub repo, open Settings, Webhooks, Add webhook.</li>
        <li>Paste the Payload URL and secret, and set the content type to application/json.</li>
        <li>Choose “Just the push event”, then save.</li>
      </ol>
    </div>
  );
}
