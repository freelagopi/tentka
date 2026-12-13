import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Store } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { TentKartLogo } from '@/components/shared/TentKartLogo';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { extractApiErrorMessage } from '@/lib/axios';
import { useAuthStore } from '@/stores/useAuthStore';
import { useToastStore } from '@/stores/useToastStore';
import { AuthShowcasePanel } from './AuthShowcasePanel';
import { registerVendorRequest } from './authApi';
import { registerVendorFormSchema } from './authSchemas';

type RegisterVendorValues = z.infer<typeof registerVendorFormSchema>;

export function RegisterVendorPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const pushToast = useToastStore((s) => s.pushToast);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterVendorValues>({
    resolver: zodResolver(registerVendorFormSchema),
    defaultValues: {
      fullName: '',
      businessName: '',
      serviceRadiusKm: 25,
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const vendorMutation = useMutation({
    mutationFn: registerVendorRequest,
    onSuccess: (data) => {
      setSession({
        accessToken: data.accessToken,
        user: data.user,
        vendor: data.vendor,
      });
      pushToast({
        variant: 'success',
        title: 'Vendor account registered',
        description: 'Your shop profile has been created with PENDING_APPROVAL status.',
      });
      navigate('/vendor', { replace: true });
    },
  });

  const apiError = vendorMutation.isError
    ? extractApiErrorMessage(vendorMutation.error, 'Vendor registration failed')
    : null;

  return (
    <div className="min-h-screen bg-surface-canvas px-4 py-8 sm:px-6 lg:py-12">
      <div className="mx-auto flex max-w-6xl flex-col items-center">
        <div className="mb-8 flex w-full items-center justify-between">
          <TentKartLogo subtitle="Vendor Partner Registration" />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-brand-primary"
          >
            Back to Marketplace
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid w-full gap-6 lg:grid-cols-[1fr_540px] lg:items-stretch">
          <AuthShowcasePanel
            badgeText="Vendor Partner Onboarding"
            heading="Bring your entire tent house & equipment inventory online."
            subheading="Configure delivery zones, setup and pickup buffer days, curated event packages, custom quotations, and private KYC verification in one workspace."
          />

          <Card className="w-full p-6 sm:p-8">
            <div className="space-y-1.5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-brand-secondary">
                <Store className="h-5 w-5" />
              </div>
              <h1 className="pt-2 text-2xl font-extrabold text-brand-ink">
                Register Your Tent House
              </h1>
              <p className="text-sm text-zinc-500">
                Create your isolated vendor tenant account to manage equipment and bookings on
                TentKart.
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
                vendorMutation.mutate({
                  fullName: v.fullName,
                  businessName: v.businessName,
                  serviceRadiusKm: v.serviceRadiusKm,
                  email: v.email,
                  phone: v.phone,
                  password: v.password,
                }),
              )}
              className="mt-5 space-y-4"
              noValidate
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Owner Full Name"
                  placeholder="Ramesh Gowda"
                  error={errors.fullName?.message}
                  {...register('fullName')}
                />
                <Input
                  label="Service Radius (km)"
                  type="number"
                  min={1}
                  max={200}
                  error={errors.serviceRadiusKm?.message}
                  {...register('serviceRadiusKm')}
                />
              </div>

              <Input
                label="Tent House / Business Name"
                placeholder="Sri Lakshmi Tent House & Decorators"
                error={errors.businessName?.message}
                {...register('businessName')}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Business Email"
                  type="email"
                  placeholder="owner@tenthouse.in"
                  error={errors.email?.message}
                  {...register('email')}
                />
                <Input
                  label="10-Digit Mobile"
                  type="tel"
                  placeholder="9845012345"
                  error={errors.phone?.message}
                  {...register('phone')}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <PasswordInput
                  label="Password"
                  placeholder="Strong password"
                  error={errors.password?.message}
                  {...register('password')}
                />
                <PasswordInput
                  label="Confirm Password"
                  placeholder="Confirm password"
                  error={errors.confirmPassword?.message}
                  {...register('confirmPassword')}
                />
              </div>

              <Button
                type="submit"
                size="lg"
                variant="secondary"
                className="w-full"
                isLoading={vendorMutation.isPending}
              >
                Register Vendor Account
              </Button>
            </form>

            <div className="mt-6 border-t border-border-subtle pt-4 text-center text-sm text-zinc-600">
              Already have a vendor account?{' '}
              <Link to="/login" className="font-semibold text-brand-primary hover:underline">
                Sign In
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
