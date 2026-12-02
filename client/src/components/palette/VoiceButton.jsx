import { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import clsx from 'clsx';
import { voiceToQuick } from '../../lib/voiceToQuick';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

// Mic button for quick add: speak a task, the final sentence is converted to quick-add syntax and handed to onText.
export function VoiceButton({ members, onText }) {
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const latest = useRef({ members, onText });
  useEffect(() => {
    latest.current = { members, onText };
  });

  useEffect(() => () => recRef.current?.abort(), []);
  useEffect(() => {
    if (!listening) return undefined;
    // Capture phase so Esc stops listening without also closing the palette.
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      recRef.current?.stop();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening]);

  if (!Recognition) return null;

  function toggle() {
    if (listening) return recRef.current?.stop();
    const rec = new Recognition();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      if (last.isFinal) latest.current.onText(voiceToQuick(last[0].transcript, latest.current.members));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Speak a task"
      aria-pressed={listening}
      className={clsx(
        'relative inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2',
        listening && 'bg-panel text-ink',
      )}
    >
      <Mic className="size-4" aria-hidden />
      {listening && (
        <span
          aria-hidden
          className="absolute top-1 right-1 size-2 rounded-full bg-bad motion-safe:animate-pulse"
        />
      )}
    </button>
  );
}
