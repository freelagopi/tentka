import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Landmark } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { useUnsavedChangesWarning } from '@/hooks/useUnsavedChangesWarning';
import { extractApiErrorMessage } from '@/lib/axios';
import { useToastStore } from '@/stores/useToastStore';
import { fetchAdminPlatformConfig, updateAdminPlatformConfig } from './adminApi';
import { adminPlatformConfigFormSchema, formatBpsToPercent } from './adminSchemas';

type ConfigFormValues = z.infer<typeof adminPlatformConfigFormSchema>;

export function AdminConfigPage() {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const configQuery = useQuery({
    queryKey: ['admin-platform-config'],
    queryFn: fetchAdminPlatformConfig,
  });

  const form = useForm<ConfigFormValues>({
    resolver: zodResolver(adminPlatformConfigFormSchema),
    defaultValues: {
      defaultCommissionBps: 1000,
      defaultAdvancePercent: 30,
      holdDurationMinutes: 15,
      pendingPaymentDeadlineMinutes: 15,
      defaultVendorApprovalSlaHours: 12,
      maxBookingDurationDays: 30,
      maxAdvanceBookingDays: 365,
      roadDetourMultiplierBps: 12500,
    },
  });

  useEffect(() => {
    if (configQuery.data?.config) {
      const c = configQuery.data.config;
      form.reset({
        defaultCommissionBps: c.defaultCommissionBps,
        defaultAdvancePercent: c.defaultAdvancePercent,
        holdDurationMinutes: c.holdDurationMinutes,
        pendingPaymentDeadlineMinutes: c.pendingPaymentDeadlineMinutes,
        defaultVendorApprovalSlaHours: c.defaultVendorApprovalSlaHours,
        maxBookingDurationDays: c.maxBookingDurationDays,
        maxAdvanceBookingDays: c.maxAdvanceBookingDays,
        roadDetourMultiplierBps: c.roadDetourMultiplierBps,
      });
    }
  }, [configQuery.data, form]);

  useUnsavedChangesWarning(form.formState.isDirty);

  const updateMutation = useMutation({
    mutationFn: (values: ConfigFormValues) => updateAdminPlatformConfig(values),
    onSuccess: () => {
      pushToast({
        variant: 'success',
        title: 'Platform configuration saved & audited',
        description: 'Applies to future operations without altering existing snapshots.',
      });
      void queryClient.invalidateQueries({ queryKey: ['admin-platform-config'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Configuration update rejected',
        description: extractApiErrorMessage(err),
      });
    },
  });

  if (configQuery.isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (configQuery.isError || !configQuery.data) {
    return (
      <ErrorState
        title="Could not load platform configuration"
        onRetry={() => void configQuery.refetch()}
      />
    );
  }

  const { config, recentChanges } = configQuery.data;
  const liveCommissionBps = form.watch('defaultCommissionBps');

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-brand-ink">
            Platform Rules &amp; Commission Configuration
          </h2>
          <p className="text-sm text-zinc-600">
            Configure operational booking limits, SLA windows, and global default commission basis
            points.
          </p>
        </div>
        <Link to="/admin/vendors">
          <Button variant="outline" size="sm">
            Vendor Commission Overrides →
          </Button>
        </Link>
      </div>

      {/* Explicit Unresolved GST Tax Assumption Notice */}
      <Card className="border-amber-300 bg-amber-50/70">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2">
              <strong className="text-sm text-brand-ink">
                Unresolved GST / Tax Policy Placeholder
              </strong>
              <Badge tone="warning">
                Placeholder GST: {formatBpsToPercent(config.gstRateBps)} ({config.gstRateBps} bps)
              </Badge>
            </div>
            <p className="text-zinc-700">{config.taxAssumptionsNote}</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <form
            onSubmit={form.handleSubmit((vals) => updateMutation.mutate(vals))}
            className="space-y-5"
          >
            {form.formState.isDirty && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950"
              >
                <span>Unsaved configuration changes pending.</span>
                <Button type="button" size="sm" variant="outline" onClick={() => form.reset()}>
                  Reset
                </Button>
              </div>
            )}
            <div className="flex items-center gap-2 border-b border-border-subtle pb-3">
              <Landmark className="h-5 w-5 text-brand-primary" />
              <h3 className="font-semibold text-brand-ink">Global Policy Parameters</h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Input
                  label="Default Commission (Basis Points: 0–5000)"
                  type="number"
                  min={0}
                  max={5000}
                  error={form.formState.errors.defaultCommissionBps?.message}
                  {...form.register('defaultCommissionBps')}
                />
                <p className="mt-1 font-mono text-xs text-brand-secondary">
                  Preview: {formatBpsToPercent(Number(liveCommissionBps || 0))} (applies where
                  vendor override is null)
                </p>
              </div>

              <Input
                label="Default Advance Payment (%)"
                type="number"
                min={10}
                max={100}
                error={form.formState.errors.defaultAdvancePercent?.message}
                {...form.register('defaultAdvancePercent')}
              />

              <Input
                label="Inventory Hold Duration (Minutes, 1–60)"
                type="number"
                min={1}
                max={60}
                error={form.formState.errors.holdDurationMinutes?.message}
                {...form.register('holdDurationMinutes')}
              />

              <Input
                label="Pending Payment Deadline (Minutes, 1–60)"
                type="number"
                min={1}
                max={60}
                error={form.formState.errors.pendingPaymentDeadlineMinutes?.message}
                {...form.register('pendingPaymentDeadlineMinutes')}
              />

              <Input
                label="Vendor Approval SLA (Hours, 1–72)"
                type="number"
                min={1}
                max={72}
                error={form.formState.errors.defaultVendorApprovalSlaHours?.message}
                {...form.register('defaultVendorApprovalSlaHours')}
              />

              <Input
                label="Max Booking Duration (Days, 1–90)"
                type="number"
                min={1}
                max={90}
                error={form.formState.errors.maxBookingDurationDays?.message}
                {...form.register('maxBookingDurationDays')}
              />

              <Input
                label="Max Advance Booking Window (Days, 7–730)"
                type="number"
                min={7}
                max={730}
                error={form.formState.errors.maxAdvanceBookingDays?.message}
                {...form.register('maxAdvanceBookingDays')}
              />

              <Input
                label="Straight-Line Road Detour Multiplier (bps, 10000–20000)"
                type="number"
                min={10000}
                max={20000}
                error={form.formState.errors.roadDetourMultiplierBps?.message}
                {...form.register('roadDetourMultiplierBps')}
              />
            </div>

            <div className="flex justify-end border-t border-border-subtle pt-4">
              <Button type="submit" isLoading={updateMutation.isPending}>
                Save Global Configuration
              </Button>
            </div>
          </form>
        </Card>

        <Card className="space-y-3">
          <h3 className="font-semibold text-brand-ink">Configuration Change History</h3>
          <p className="text-xs text-zinc-500">
            Last updated: {new Date(config.updatedAt).toLocaleString()}
          </p>
          {recentChanges.length === 0 ? (
            <p className="text-xs text-zinc-500">No configuration edits logged yet.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {recentChanges.map((entry) => {
                const actor =
                  entry.actorId && typeof entry.actorId === 'object'
                    ? entry.actorId.email
                    : entry.actorRole;
                return (
                  <div key={entry._id} className="rounded-xl border border-border-subtle p-2.5">
                    <p className="font-semibold text-brand-ink">{entry.action}</p>
                    <p className="text-zinc-500">
                      By {actor} • {new Date(entry.createdAt).toLocaleString()}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
