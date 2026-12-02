import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Field, Input } from '../../components/ui/Field';
import { Button } from '../../components/ui/Button';
import { api, errorMessage, fieldErrors } from '../../lib/api';

const schema = z.object({
  password: z.string().min(8, 'At least 8 characters').max(72).regex(/[A-Za-z]/, 'Add at least one letter').regex(/\d/, 'Add at least one number'),
});

// Chooses a new password with the single-use token from the email link.
export default function Reset({ token, onDone, onAskAgain }) {
  const [serverError, setServerError] = useState('');
  const [dead, setDead] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { password: '' } });

  const onSubmit = async ({ password }) => {
    setServerError('');
    try {
      await api.post('/auth/reset', { token, password });
      toast.success('Password changed. Log in with the new one.');
      onDone();
    } catch (err) {
      const details = fieldErrors(err).filter((d) => d.field === 'password');
      if (details.length) return setError('password', { message: details[0].message });
      setServerError(errorMessage(err));
      if (err.response?.status === 400) setDead(true);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {serverError && <p role="alert" className="rounded-[var(--radius)] bg-bad-bg px-3 py-2.5 text-sm text-bad">{serverError}</p>}
      {dead ? (
        <Button size="lg" onClick={onAskAgain} className="w-full">Ask for a new link</Button>
      ) : (
        <>
          <Field label="New password" hint="At least 8 characters, with a letter and a number." error={errors.password?.message}>
            {(a) => <Input {...a} type="password" autoComplete="new-password" autoFocus {...register('password')} />}
          </Field>
          <Button type="submit" size="lg" loading={isSubmitting} className="mt-2 w-full">Change password</Button>
        </>
      )}
    </form>
  );
}
