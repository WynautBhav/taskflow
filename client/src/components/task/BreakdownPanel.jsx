import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useTaskActions } from '../../hooks/useBoards';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Check';

const MAX_CHECKLIST = 50;

// "Break down" in the task drawer: asks the AI for checklist steps and shows them as suggestions.
// Nothing is saved until the person ticks the ones they want and presses Add.
export function BreakdownPanel({ task, boardId, canEdit }) {
  const status = useQuery({ queryKey: ['ai', 'status'], queryFn: () => api.get('/ai/status').then((r) => r.data), staleTime: Infinity });
  const { update } = useTaskActions(boardId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState(null); // [{ text, on }] while suggestions are showing

  if (!canEdit) return null;
  const configured = status.data?.configured;
  const checklist = task.checklist || [];
  const room = MAX_CHECKLIST - checklist.length;
  const chosen = (items || []).filter((i) => i.on);

  const suggest = async () => {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(`/ai/${boardId}/tasks/${task._id}/breakdown`);
      setItems(data.items.map((text) => ({ text, on: true })));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const accept = () => {
    const keep = chosen.slice(0, Math.max(room, 0)).map((i) => ({ text: i.text, done: false }));
    const existing = checklist.map(({ _id, text, done }) => ({ _id, text, done }));
    update.mutate({ id: task._id, checklist: [...existing, ...keep] }, { onSuccess: () => setItems(null) });
  };

  return (
    <section className="mt-5" aria-labelledby="ai-h">
      <div className="flex items-center justify-between gap-3">
        <h3 id="ai-h" className="text-[13px] font-semibold">Break down with AI</h3>
        {!items && (
          <Button
            size="sm"
            variant="secondary"
            loading={busy}
            disabled={!configured || room <= 0}
            onClick={suggest}
            title={configured ? undefined : 'Set GEMINI_API_KEY on the server to turn this on'}
          >
            <Sparkles className="size-3.5" /> {status.isLoading || configured ? 'Suggest steps' : 'AI not configured'}
          </Button>
        )}
      </div>
      {room <= 0 && !items && <p className="mt-1.5 text-[13px] text-muted">The checklist is full (50 items).</p>}
      {error && <p role="alert" className="mt-2 rounded-[var(--radius)] bg-bad-bg px-3 py-2 text-[13px] text-bad">{error}</p>}
      {items && (
        <div className="mt-2 rounded-[var(--radius)] border border-dashed border-line-strong p-3">
          <p className="text-[13px] text-muted">Suggestions. Untick any you do not want; nothing is added until you press Add.</p>
          <ul className="mt-2 flex flex-col">
            {items.map((item, i) => (
              <li key={`${i}-${item.text}`}className="flex min-h-9 items-center gap-2.5 rounded-lg px-1 hover:bg-panel">
                <Checkbox
                  checked={item.on}
                  onCheckedChange={(on) => setItems(items.map((x, j) => (j === i ? { ...x, on: !!on } : x)))}
                  label={`Add: ${item.text}`}
                />
                <span className="flex-1 text-[14px]">{item.text}</span>
              </li>
            ))}
          </ul>
          {chosen.length > room && <p className="mt-1 text-[13px] text-muted">Only the first {room} fit in the checklist.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={accept} loading={update.isPending} disabled={!chosen.length}>
              Add {chosen.length || ''} to checklist
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setItems(null)}>Dismiss</Button>
          </div>
        </div>
      )}
    </section>
  );
}
