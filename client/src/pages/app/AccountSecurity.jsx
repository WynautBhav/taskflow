import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Field, Input } from '../../components/ui/Field';
import { Button } from '../../components/ui/Button';
import { Pill } from '../../components/ui/States';
import { useAuth } from '../../stores/authStore';
import { api, errorMessage } from '../../lib/api';

// Two-step sign-in with an emailed code. Changing it asks for the password again.
export default function AccountSecurity() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const on = !!user.twoFactorEnabled;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(`/auth/2fa/${on ? 'disable' : 'enable'}`, { password });
      setUser(data.user);
      setPassword('');
      toast.success(on ? 'Two-step sign-in is off' : 'Two-step sign-in is on');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-4 py-6 sm:px-6">
      <h2 className="font-display text-[clamp(1.25rem,1.1rem+0.6vw,1.6rem)] font-semibold">Security</h2>
      <section aria-labelledby="tfa-h" className="mt-4 max-w-xl rounded-[var(--radius)] border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center gap-3">
          <ShieldCheck className="size-5 text-muted" aria-hidden />
          <h3 id="tfa-h" className="text-[15px] font-semibold">Two-step sign-in</h3>
          <Pill tone={on ? 'good' : 'neutral'}>{on ? 'On' : 'Off'}</Pill>
        </div>
        <p className="mt-2 text-sm text-muted">
          {on
            ? <>After your password, we email a 6-digit code to <b className="font-medium text-ink">{user.email}</b>. Anyone who learns your password still cannot log in without it.</>
            : <>Turn it on and every log in also needs a 6-digit code we email to <b className="font-medium text-ink">{user.email}</b>.</>}
        </p>
        <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-3 sm:max-w-sm">
          {error && <p role="alert" className="rounded-[var(--radius)] bg-bad-bg px-3 py-2.5 text-sm text-bad">{error}</p>}
          <Field label="Your password" hint={on ? 'Needed to turn it off.' : 'Needed to turn it on.'}>
            {(a) => <Input {...a} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <Button type="submit" variant={on ? 'secondary' : 'primary'} loading={busy} disabled={!password} className="self-start">
            {on ? 'Turn off two-step sign-in' : 'Turn on two-step sign-in'}
          </Button>
        </form>
      </section>
    </div>
  );
}
