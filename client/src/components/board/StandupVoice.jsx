import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CalendarCheck, Mic, Square } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage } from '../../lib/api';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { ErrorState, Pill, SkeletonRows } from '../ui/States';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const MAX = 1000;

// The speaker's update during their turn. The mic transcribes live (Chrome and Edge); typing works everywhere.
// Every change is sent to the board, so everyone following the standup reads it as it is spoken.
export function SpeakUpdate({ value, onChange }) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const recRef = useRef(null);
  const base = useRef('');
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => () => recRef.current?.abort(), []);

  const start = () => {
    const rec = new Recognition();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = true;
    base.current = value ? `${value.trim()} ` : '';
    rec.onresult = (e) => {
      let final = '';
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else live += e.results[i][0].transcript;
      }
      if (final) {
        base.current = `${base.current}${final.trim()} `.slice(0, MAX);
        latest.current(base.current.trim());
      }
      setInterim(live);
      if (live) latest.current(`${base.current}${live}`.slice(0, MAX));
    };
    const stop = () => { setListening(false); setInterim(''); };
    rec.onend = stop;
    rec.onerror = stop;
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      stop();
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="standup-update" className="text-sm font-medium">Your update</label>
      <textarea
        id="standup-update"
        value={value}
        maxLength={MAX}
        rows={3}
        readOnly={listening}
        onChange={(e) => onChange(e.target.value)}
        placeholder={Recognition ? 'Press Speak and talk, or type here.' : 'Type what you did, what you are on and what is stuck.'}
        className="w-full resize-none rounded-lg bg-surface-1 px-3 py-2 text-sm shadow-[0_0_0_1px_var(--line-2)] outline-none focus:shadow-[0_0_0_2px_var(--flame)] max-sm:text-[16px]"
      />
      <div className="flex flex-wrap items-center gap-2">
        {Recognition && (
          <Button variant={listening ? 'secondary' : 'flame'} size="sm" aria-pressed={listening} onClick={() => (listening ? recRef.current?.stop() : start())}>
            {listening ? <Square className="size-3.5" /> : <Mic className="size-4" />}
            {listening ? 'Stop' : 'Speak'}
          </Button>
        )}
        <span aria-live="polite" className={clsx('text-xs text-ink-3', listening && 'text-bad')}>
          {listening ? (interim ? 'Listening…' : 'Listening. Start talking.') : 'Everyone on the board sees this.'}
        </span>
      </div>
    </div>
  );
}

// "Plan my day": your open tasks on this board in the order to do them, with a reason for each.
// Uses your standup update as a hint when you gave one. Nothing is saved.
export function PlanDay({ boardId, note = '', onOpenTask, variant = 'secondary' }) {
  const [open, setOpen] = useState(false);
  const plan = useMutation({ mutationFn: () => api.post(`/ai/${boardId}/plan`, { note: note.slice(0, MAX) }).then((r) => r.data) });
  const d = plan.data;
  const show = () => {
    setOpen(true);
    plan.mutate();
  };

  return (
    <>
      <Button variant={variant} onClick={show}>
        <CalendarCheck className="size-4" /> Plan my day
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="Plan my day" description="Your open tasks on this board, in the order to do them today." className="sm:w-[min(560px,calc(100vw-32px))]">
        {plan.isPending && <SkeletonRows rows={4} />}
        {plan.error && <ErrorState message={errorMessage(plan.error)} onRetry={() => plan.mutate()} />}
        {d && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={d.ai ? 'flame' : 'neutral'}>{d.ai ? 'Planned by AI' : 'By due date and priority'}</Pill>
              {note && <Pill tone="neutral">Uses your standup update</Pill>}
            </div>
            <p className="text-sm">{d.summary}</p>
            {d.items.length > 0 && (
              <ol className="flex flex-col">
                {d.items.map((item, i) => (
                  <li key={item.taskId}>
                    <button
                      type="button"
                      onClick={() => { setOpen(false); onOpenTask?.(item.taskId); }}
                      className="flex w-full items-baseline gap-3 rounded-lg px-1.5 py-2 text-left transition-colors [@media(hover:hover)]:hover:bg-hover focus-visible:outline-2 focus-visible:outline-flame"
                    >
                      <span className="tabular w-5 shrink-0 text-right text-sm text-ink-3">{i + 1}.</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="tabular shrink-0 text-xs text-ink-3">{item.key}</span>
                          <span className="text-sm font-medium [overflow-wrap:anywhere]">{item.title}</span>
                        </span>
                        <span className={clsx('mt-0.5 block text-[13px]', item.blocked ? 'text-bad' : 'text-ink-3')}>{item.why}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
