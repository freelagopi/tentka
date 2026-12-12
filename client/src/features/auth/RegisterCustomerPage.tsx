import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { TentKartLogo } from '@/components/shared/TentKartLogo';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { extractApiErrorMessage } from '@/lib/axios';
import { useAuthStore } from '@/stores/useAuthStore';
import { useToastStore } from '@/stores/useToastStore';
import { registerCustomerRequest } from './authApi';
import { registerCustomerFormSchema } from './authSchemas';

type RegisterCustomerValues = z.infer<typeof registerCustomerFormSchema>;

export function RegisterCustomerPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const pushToast = useToastStore((s) => s.pushToast);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterCustomerValues>({
    resolver: zodResolver(registerCustomerFormSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const registerMutation = useMutation({
    mutationFn: registerCustomerRequest,
    onSuccess: (data) => {
      setSession({
        accessToken: data.accessToken,
        user: data.user,
        vendor: data.vendor,
      });
      pushToast({
        variant: 'success',
        title: 'Account created',
        description: 'Welcome to TentKart!',
      });
      navigate('/', { replace: true });
    },
  });

  const apiError = registerMutation.isError
    ? extractApiErrorMessage(registerMutation.error, 'Registration failed')
    : null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-canvas px-4 py-10">
      <div className="mb-6">
        <TentKartLogo subtitle="Customer Account Registration" />
      </div>

      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="space-y-1.5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary">
            <UserPlus className="h-5 w-5" />
          </div>
          <h1 className="pt-2 text-2xl font-bold text-brand-ink">Create Customer Account</h1>
          <p className="text-sm text-zinc-500">
            Book tents, seating, lighting, and event setups from verified local vendors.
          </p>
        </div>

        {apiError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800"
          >
            {apiError}
          </div>
        )}

        <form
          onSubmit={handleSubmit((v) =>
            registerMutation.mutate({
              fullName: v.fullName,
              email: v.email,
              phone: v.phone,
              password: v.password,
            }),
          )}
          className="mt-5 space-y-4"
          noValidate
        >
          <Input
            label="Full Name"
            placeholder="Priya Sharma"
            error={errors.fullName?.message}
            {...register('fullName')}
          />

          <Input
            label="Email Address"
            type="email"
            placeholder="priya@example.com"
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="10-Digit Mobile Number"
            type="tel"
            placeholder="9876543210"
            error={errors.phone?.message}
            {...register('phone')}
          />

          <Input
            label="Password"
            type="password"
            placeholder="Min 8 chars, upper, lower, digit, symbol"
            hint="Use 8+ chars with uppercase, lowercase, number, and special character."
            error={errors.password?.message}
            {...register('password')}
          />

          <Input
            label="Confirm Password"
            type="password"
            placeholder="Re-enter your password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />

          <Button type="submit" className="w-full" isLoading={registerMutation.isPending}>
            Create Account
          </Button>
        </form>

        <div className="mt-6 border-t border-border-subtle pt-4 text-center text-sm text-zinc-600">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-brand-primary hover:underline">
            Sign In
          </Link>
        </div>
      </Card>
    </div>
  );
}
