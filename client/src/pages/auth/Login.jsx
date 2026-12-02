import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import AuthLayout from './AuthLayout';
import { Field, Input } from '../../components/ui/Field';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../stores/authStore';
import { errorMessage } from '../../lib/api';
import VerifyOtp from './VerifyOtp';
import Forgot from './Forgot';
import Reset from './Reset';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});

export default function Login() {
  const login = useAuth((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [serverError, setServerError] = useState('');
  const [challenge, setChallenge] = useState(null); // { challengeId, email } while the emailed code is awaited
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const finish = (user) => {
    toast.success(`Welcome back, ${user.name.split(' ')[0]}`);
    navigate(location.state?.from || '/app', { replace: true });
  };
  const view = (next) => setParams(next ? { [next.key]: next.value } : {}, { replace: true });
  const resetToken = params.get('reset');
  const forgot = params.get('mode') === 'forgot';

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const result = await login(values);
      if (result.needs2fa) return setChallenge({ challengeId: result.challengeId, email: values.email });
      finish(result);
    } catch (err) {
      const msg = errorMessage(err);
      setServerError(msg);
      if (err.response?.status === 429) toast.error(msg);
    }
  };

  if (resetToken) {
    return (
      <AuthLayout title="Choose a new password" subtitle="This link works once.">
        <Reset token={resetToken} onDone={() => view(null)} onAskAgain={() => view({ key: 'mode', value: 'forgot' })} />
      </AuthLayout>
    );
  }
  if (forgot) {
    return (
      <AuthLayout title="Reset your password" subtitle="We will email you a link to choose a new one.">
        <Forgot onBack={() => view(null)} />
      </AuthLayout>
    );
  }
  if (challenge) {
    return (
      <AuthLayout title="Check your email" subtitle="Two-step sign-in is on for this account.">
        <VerifyOtp {...challenge} onBack={() => setChallenge(null)} onDone={finish} />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      title="Log in to TaskFlow"
      subtitle="Pick up your boards where you left them."
      footer={<>New here? <Link to="/register" className="font-medium text-ink underline underline-offset-4">Create an account</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        {serverError && <p role="alert" className="rounded-[var(--radius)] bg-bad-bg px-3 py-2.5 text-sm text-bad">{serverError}</p>}
        <Field label="Email" error={errors.email?.message}>
          {(a) => <Input {...a} type="email" autoComplete="email" placeholder="you@college.edu" {...register('email')} />}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(a) => <Input {...a} type="password" autoComplete="current-password" {...register('password')} />}
        </Field>
        <Link to="/login?mode=forgot" className="-mt-2 self-start text-[14px] text-muted underline underline-offset-4 hover:text-ink">Forgot your password?</Link>
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-2 w-full">Log in</Button>
      </form>
    </AuthLayout>
  );
}
