import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Check, Copy, Link2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { api, errorMessage } from '../../lib/api';

// Owner-only: turn a read-only public link on, scan or copy it, replace it, or switch it off.
export function ShareDialog({ boardId, open, onOpenChange }) {
  const qc = useQueryClient();
  const key = ['share', boardId];
  const share = useQuery({ queryKey: key, queryFn: async () => (await api.get(`/share/${boardId}`)).data, enabled: open });
  const token = share.data?.token || null;
  const url = token ? `${window.location.origin}/s/${token}` : '';
  const [qrFor, setQrFor] = useState({ url: '', data: '' });
  const qr = qrFor.url === url ? qrFor.data : '';
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!url) return undefined;
    let live = true;
    QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: 'M' }).then((data) => live && setQrFor({ url, data }), () => {});
    return () => { live = false; };
  }, [url]);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const turnOn = useMutation({
    mutationFn: async () => (await api.post(`/share/${boardId}`)).data,
    onSuccess: (d) => qc.setQueryData(key, { token: d.token }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const turnOff = useMutation({
    mutationFn: () => api.delete(`/share/${boardId}`),
    onSuccess: () => { qc.setQueryData(key, { token: null }); toast('Sharing stopped'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      toast.error('Could not copy the link');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Share this board" description="Anyone with this link sees the board live, read-only. No names or emails.">
      {share.isLoading ? (
        <p role="status" className="py-8 text-center text-sm text-ink-3">Loading…</p>
      ) : share.error ? (
        <div role="alert" className="flex flex-col items-start gap-2 py-2">
          <p className="text-sm text-bad">{errorMessage(share.error)}</p>
          <Button size="sm" variant="secondary" onClick={() => share.refetch()}>Try again</Button>
        </div>
      ) : !token ? (
        <Button onClick={() => turnOn.mutate()} loading={turnOn.isPending} className="w-full">
          <Link2 className="size-4" /> Turn on sharing
        </Button>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="mx-auto flex size-60 items-center justify-center rounded-lg bg-white p-1 shadow-card sm:size-64">
            {qr ? <img src={qr} alt="QR code for the share link" className="size-full [image-rendering:pixelated]" /> : <span className="text-xs text-ink-3">Making QR…</span>}
          </div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={url}
              aria-label="Share link"
              onFocus={(e) => e.target.select()}
              className="h-9 min-w-0 flex-1 rounded-md bg-surface-3 px-3 font-mono text-xs text-ink shadow-[0_0_0_1px_var(--line-2)] focus:shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--flame)] focus:outline-none pointer-coarse:min-h-11"
            />
            <Button variant="secondary" onClick={copy} aria-live="polite">
              {copied ? <Check className="size-4 text-good" /> : <Copy className="size-4" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => turnOn.mutate()} loading={turnOn.isPending} title="The old link and QR stop working">New link</Button>
            <Button variant="danger" size="sm" onClick={() => turnOff.mutate()} loading={turnOff.isPending}>Stop sharing</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
