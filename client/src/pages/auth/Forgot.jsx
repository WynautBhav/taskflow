import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Field, Input } from '../../components/ui/Field';
import { Button } from '../../components/ui/Button';
import { api, errorMessage } from '../../lib/api';

const schema = z.object({ email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email') });

// Asks for a reset link. The answer never says whether the email has an account.
export default function Forgot({ onBack }) {
  const [sentTo, setSentTo] = useState('');
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await api.post('/auth/forgot', values);
      setSentTo(values.email);
    } catch (err) {
      setServerError(errorMessage(err));
    }
  };

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4" role="status">
        <p className="text-[15px] text-ink-2">If <b className="font-medium text-ink">{sentTo}</b> has an account, a reset link is on its way. It works once and expires in 30 minutes.</p>
        <button type="button" onClick={onBack} className="self-start text-[14px] text-muted underline underline-offset-4 hover:text-ink">Back to log in</button>
      </div>
    );
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {serverError && <p role="alert" className="rounded-[var(--radius)] bg-bad-bg px-3 py-2.5 text-sm text-bad">{serverError}</p>}
      <Field label="Email" error={errors.email?.message}>
        {(a) => <Input {...a} type="email" autoComplete="email" autoFocus placeholder="you@college.edu" {...register('email')} />}
      </Field>
      <Button type="submit" size="lg" loading={isSubmitting} className="mt-2 w-full">Send reset link</Button>
      <button type="button" onClick={onBack} className="self-start text-[14px] text-muted underline underline-offset-4 hover:text-ink">Back to log in</button>
    </form>
  );
}
