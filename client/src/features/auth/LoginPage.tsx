import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { LockKeyhole, Shield, Store, User } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { DemoModeBadge } from '@/components/shared/DemoModeBadge';
import { TentKartLogo } from '@/components/shared/TentKartLogo';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { extractApiErrorMessage } from '@/lib/axios';
import { cn } from '@/lib/cn';
import { getHomePathForRole, useAuthStore } from '@/stores/useAuthStore';
import { useToastStore } from '@/stores/useToastStore';
import { loginRequest } from './authApi';
import { loginFormSchema } from './authSchemas';
import { useDemoModeStatus } from './useDemoModeStatus';

type LoginFormValues = z.infer<typeof loginFormSchema>;

const DEMO_ROLE_CARDS = [
  {
    key: 'CUSTOMER',
    badge: 'CUSTOMER DEMO',
    email: 'customer.demo@tentkart.test',
    description: 'Explore vendors, equipment and booking requests',
    cta: 'Continue as Customer',
    icon: User,
    accentClass: 'bg-brand-primary-soft text-brand-primary',
  },
  {
    key: 'VENDOR',
    badge: 'VENDOR DEMO',
    email: 'vendor.demo@tentkart.test',
    description: 'Manage equipment, packages and inventory',
    cta: 'Continue as Vendor',
    icon: Store,
    accentClass: 'bg-teal-50 text-brand-secondary',
  },
  {
    key: 'SUPER_ADMIN',
    badge: 'SUPER ADMIN DEMO',
    email: 'admin.demo@tentkart.test',
    description: 'Manage platform governance and vendor approvals',
    cta: 'Continue as Super Admin',
    icon: Shield,
    accentClass: 'bg-amber-50 text-amber-800',
  },
] as const;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((s) => s.setSession);
  const pushToast = useToastStore((s) => s.pushToast);
  const { data: demoStatus } = useDemoModeStatus();
  const [selectedDemoEmail, setSelectedDemoEmail] = useState<string | null>(null);

  const clientEnvFlag = (import.meta.env.VITE_APP_ENV || '').toLowerCase();
  const isDemoActive =
    clientEnvFlag !== 'production' &&
    Boolean(demoStatus?.demoModeEnabled) &&
    demoStatus?.environment !== 'production';

  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { identifier: '', password: '' },
  });

  const loginMutation = useMutation({
    mutationFn: (values: LoginFormValues) => loginRequest(values),
    onSuccess: (data) => {
      setSession({
        accessToken: data.accessToken,
        user: data.user,
        vendor: data.vendor,
      });
      pushToast({
        variant: 'success',
        title: `Welcome back, ${data.user.fullName}`,
      });
      const redirectFrom = (location.state as { from?: { pathname?: string } } | null)?.from
        ?.pathname;
      const roleHome = getHomePathForRole(data.user.role);
      const isCompatibleRedirect =
        redirectFrom &&
        redirectFrom !== '/login' &&
        ((data.user.role === 'VENDOR' && redirectFrom.startsWith('/vendor')) ||
          (data.user.role === 'SUPER_ADMIN' && redirectFrom.startsWith('/admin')) ||
          (data.user.role === 'CUSTOMER' &&
            !redirectFrom.startsWith('/vendor') &&
            !redirectFrom.startsWith('/admin')));
      navigate(isCompatibleRedirect ? redirectFrom : roleHome, {
        replace: true,
      });
    },
  });

  const handleSelectDemoRole = (email: string) => {
    setSelectedDemoEmail(email);
    setValue('identifier', email, { shouldValidate: true, shouldDirty: true });
    setValue('password', '', { shouldValidate: false });
    setFocus('password');
  };

  const apiError = loginMutation.isError
    ? extractApiErrorMessage(loginMutation.error, 'Invalid credentials')
    : null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface-canvas px-4 py-10">
      <div className="mb-6 flex flex-col items-center gap-2">
        <TentKartLogo subtitle="Trusted Event Equipment Marketplace" />
        <DemoModeBadge />
      </div>

      <div
        className={cn(
          'grid w-full gap-6',
          isDemoActive ? 'max-w-5xl lg:grid-cols-[440px_1fr] lg:items-start' : 'max-w-md',
        )}
      >
        <Card className="w-full p-6 sm:p-8">
          <div className="space-y-1.5">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary">
              <LockKeyhole className="h-5 w-5" />
            </div>
            <h1 className="pt-2 text-2xl font-bold text-brand-ink">Sign in to TentKart</h1>
            <p className="text-sm text-zinc-500">
              Access your customer bookings, vendor shop, or platform console.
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
            onSubmit={handleSubmit((values) => loginMutation.mutate(values))}
            className="mt-5 space-y-4"
            noValidate
          >
            <Input
              label="Email or 10-digit Mobile"
              type="text"
              autoComplete="username"
              placeholder="name@example.com or 9876543210"
              error={errors.identifier?.message}
              {...register('identifier')}
            />

            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder={
                selectedDemoEmail ? 'Enter configured demo password' : 'Enter your password'
              }
              error={errors.password?.message}
              {...register('password')}
            />

            {selectedDemoEmail && isDemoActive && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Preselected demo account: <strong className="font-mono">{selectedDemoEmail}</strong>
                . Enter your local configured demo password to sign in securely.
              </p>
            )}

            <Button type="submit" className="w-full" isLoading={loginMutation.isPending}>
              Sign In
            </Button>
          </form>

          <div className="mt-6 space-y-3 border-t border-border-subtle pt-5 text-center text-sm text-zinc-600">
            <p>
              New to TentKart?{' '}
              <Link to="/register" className="font-semibold text-brand-primary hover:underline">
                Create Customer Account
              </Link>
            </p>
            <Link
              to="/register/vendor"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-brand-secondary hover:underline"
            >
              <Store className="h-3.5 w-3.5" />
              Own a Tent House? Register as a Vendor →
            </Link>
          </div>
        </Card>

        {isDemoActive && (
          <section
            aria-label="Explore TentKart Demo"
            className="space-y-4 rounded-2xl border border-border-subtle bg-surface-card p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-brand-ink">
                  Explore TentKart Demo
                </h2>
                <p className="mt-0.5 text-xs text-zinc-600">
                  Select a role card to prefill its demo email, then enter the password configured
                  in your server environment.
                </p>
              </div>
              <DemoModeBadge />
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {DEMO_ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                const isSelected = selectedDemoEmail === card.email;
                return (
                  <div
                    key={card.key}
                    className={cn(
                      'flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors sm:flex-col lg:flex-row lg:items-center',
                      isSelected
                        ? 'border-brand-primary bg-brand-primary-soft/30'
                        : 'border-border-subtle bg-surface-canvas hover:border-zinc-300',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                          card.accentClass,
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-bold tracking-wider text-zinc-500">
                          {card.badge}
                        </p>
                        <p className="font-mono text-xs font-semibold text-brand-ink">
                          {card.email}
                        </p>
                        <p className="text-xs text-zinc-600">{card.description}</p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? 'primary' : 'outline'}
                      className="shrink-0"
                      onClick={() => handleSelectDemoRole(card.email)}
                    >
                      {card.cta}
                    </Button>
                  </div>
                );
              })}
            </div>

            <p className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-zinc-600">
              All demo logins authenticate through real JWT, bcrypt, CSRF, and RBAC validation via{' '}
              <code>POST /api/v1/auth/login</code>. Live Razorpay payments (Phase 7) remain
              postponed; bookings remain in <code>PENDING_PAYMENT</code> cleanly.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
