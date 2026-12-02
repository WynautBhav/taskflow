import { useEffect, useRef, useState } from 'react';
import { Field, Input } from '../../components/ui/Field';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../stores/authStore';
import { errorMessage } from '../../lib/api';

// Second step of sign-in: the 6-digit code from the email. Submits by itself on the 6th digit.
export default function VerifyOtp({ challengeId, email, onBack, onDone }) {
  const verify = useAuth((s) => s.verify2fa);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const submit = async (value) => {
    if (busy || locked || value.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      onDone(await verify({ challengeId, code: value }));
    } catch (err) {
      setError(errorMessage(err));
      if (err.response?.status === 429 || err.response?.data?.message?.includes('expired')) setLocked(true);
      setCode('');
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(code);
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <p className="text-[15px] text-ink-2">We emailed a 6-digit code to <b className="font-medium text-ink">{email}</b>. It works for 10 minutes.</p>
      {error && <p role="alert" className="rounded-[var(--radius)] bg-bad-bg px-3 py-2.5 text-sm text-bad">{error}</p>}
      <Field label="Sign-in code">
        {(a) => (
          <Input
            {...a}
            ref={input}
            value={code}
            onChange={(e) => {
              const next = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(next);
              if (next.length === 6) submit(next);
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            disabled={locked}
            className="tabular h-12 text-center text-[22px] tracking-[0.5em]"
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={busy} disabled={locked || code.length !== 6} className="w-full">Verify and log in</Button>
      <button type="button" onClick={onBack} className="self-start text-[14px] text-muted underline underline-offset-4 hover:text-ink">
        {locked ? 'Log in again to get a new code' : 'Use a different account'}
      </button>
    </form>
  );
}
