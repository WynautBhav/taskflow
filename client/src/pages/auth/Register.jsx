import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import AuthLayout from './AuthLayout';
import { Field, Input } from '../../components/ui/Field';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../stores/authStore';
import { errorMessage, fieldErrors } from '../../lib/api';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email'),
  password: z
    .string()
    .min(8, 'At least 8 characters')
    .max(72)
    .regex(/[A-Za-z]/, 'Add at least one letter')
    .regex(/\d/, 'Add at least one number'),
});

export default function Register() {
  const registerUser = useAuth((s) => s.register);
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      await registerUser(values);
      toast.success('Account created');
      navigate('/app', { replace: true });
    } catch (err) {
      const details = fieldErrors(err);
      details.forEach((d) => d.field in schema.shape && setError(d.field, { message: d.message }));
      if (!details.length) setServerError(errorMessage(err));
    }
  };

  return (
    <AuthLayout
      title="Create your TaskFlow account"
      subtitle="One account for every board. Create a board or join one with a code."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-ink underline underline-offset-4">Log in</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {serverError && <p role="alert" className="rounded-[var(--radius)] bg-bad-bg px-3 py-2.5 text-sm text-bad">{serverError}</p>}
        <Field label="Your name" error={errors.name?.message}>
          {(a) => <Input {...a} autoComplete="name" placeholder="Aarav Mehta" {...register('name')} />}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {(a) => <Input {...a} type="email" autoComplete="email" placeholder="you@college.edu" {...register('email')} />}
        </Field>
        <Field label="Password" hint="At least 8 characters, with a letter and a number." error={errors.password?.message}>
          {(a) => <Input {...a} type="password" autoComplete="new-password" {...register('password')} />}
        </Field>
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-2 w-full">Create account</Button>
      </form>
    </AuthLayout>
  );
}
