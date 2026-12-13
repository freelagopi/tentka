import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/lib/axios';
import { useUnsavedChangesWarning } from '@/hooks/useUnsavedChangesWarning';
import { useAuthStore } from '@/stores/useAuthStore';
import { useToastStore } from '@/stores/useToastStore';
import { fetchVendorProfile, updateVendorProfile, uploadVendorPublicImage } from './vendorApi';
import { vendorProfileFormSchema } from './vendorSchemas';

type ProfileFormValues = z.infer<typeof vendorProfileFormSchema>;

export function VendorProfilePage({ mode = 'profile' }: { mode?: 'profile' | 'settings' }) {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);
  const setAuthSession = useAuthStore((s) => s.setSession);
  const authState = useAuthStore();
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'banner' | null>(null);

  const profileQuery = useQuery({
    queryKey: ['vendor-profile'],
    queryFn: fetchVendorProfile,
  });

  const v = profileQuery.data;

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(vendorProfileFormSchema),
    values: v
      ? {
          businessName: v.businessName || '',
          ownerName: v.ownerName || '',
          description: v.description || '',
          contactEmail: v.contactEmail || '',
          contactPhone: v.contactPhone || '',
          timezone: v.timezone || 'Asia/Kolkata',
          logoUrl: v.logo?.url || '',
          bannerUrl: v.bannerImages?.[0]?.url || '',
          line1: v.address?.line1 || '',
          landmark: v.address?.landmark || '',
          city: v.address?.city || '',
          state: v.address?.state || '',
          pincode: v.address?.pincode || '560001',
          lng: v.location?.coordinates?.[0] ?? 77.5946,
          lat: v.location?.coordinates?.[1] ?? 12.9716,
          serviceRadiusKm: v.serviceRadiusKm ?? 25,
          openTime: v.operatingHours?.openTime || '08:00',
          closeTime: v.operatingHours?.closeTime || '22:00',
          setupPolicyNote: v.policies?.setupPolicyNote || '',
          pickupPolicyNote: v.policies?.pickupPolicyNote || '',
          baseDeliveryFeeInr: (v.pricingConfig?.baseDeliveryFeePaise ?? 0) / 100,
          perKmDeliveryFeeInr: (v.pricingConfig?.perKmDeliveryFeePaise ?? 0) / 100,
          defaultInstallationFeeInr: (v.pricingConfig?.defaultInstallationFeePaise ?? 0) / 100,
          advancePaymentPercent: v.pricingConfig?.advancePaymentPercent ?? 30,
          gstRegistered: v.pricingConfig?.gstRegistered ?? true,
        }
      : undefined,
  });

  const saveMutation = useMutation({
    mutationFn: (vals: ProfileFormValues) =>
      updateVendorProfile({
        businessName: vals.businessName,
        ownerName: vals.ownerName,
        description: vals.description,
        contactEmail: vals.contactEmail,
        contactPhone: vals.contactPhone,
        timezone: vals.timezone,
        logo: vals.logoUrl
          ? { publicId: v?.logo?.publicId || 'vendor-logo', url: vals.logoUrl }
          : null,
        bannerImages: vals.bannerUrl
          ? [{ publicId: v?.bannerImages?.[0]?.publicId || 'vendor-banner', url: vals.bannerUrl }]
          : [],
        address: {
          line1: vals.line1,
          landmark: vals.landmark,
          city: vals.city,
          state: vals.state,
          pincode: vals.pincode,
        },
        coordinates: [vals.lng, vals.lat],
        serviceRadiusKm: vals.serviceRadiusKm,
        operatingHours: {
          openTime: vals.openTime,
          closeTime: vals.closeTime,
          daysOpen: v?.operatingHours?.daysOpen || [
            'Mon',
            'Tue',
            'Wed',
            'Thu',
            'Fri',
            'Sat',
            'Sun',
          ],
        },
        policies: {
          setupPolicyNote: vals.setupPolicyNote,
          pickupPolicyNote: vals.pickupPolicyNote,
        },
        pricingConfig: {
          baseDeliveryFeePaise: Math.round(vals.baseDeliveryFeeInr * 100),
          perKmDeliveryFeePaise: Math.round(vals.perKmDeliveryFeeInr * 100),
          defaultInstallationFeePaise: Math.round(vals.defaultInstallationFeeInr * 100),
          advancePaymentPercent: vals.advancePaymentPercent,
          gstRegistered: vals.gstRegistered,
        },
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['vendor-profile'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      if (authState.accessToken && authState.user) {
        setAuthSession({
          accessToken: authState.accessToken,
          user: authState.user,
          vendor: {
            _id: updated._id,
            userId: authState.user._id,
            businessName: updated.businessName,
            slug: updated.slug,
            ownerName: updated.ownerName,
            timezone: updated.timezone,
            serviceRadiusKm: updated.serviceRadiusKm,
            approvalStatus: updated.approvalStatus,
            isActive: true,
          },
        });
      }
      form.reset(form.getValues());
      pushToast({ variant: 'success', title: 'Business profile saved' });
    },
  });

  useUnsavedChangesWarning(form.formState.isDirty);

  const handleImageFile = async (type: 'logo' | 'banner', file?: File) => {
    if (!file) return;
    setUploadingAsset(type);
    try {
      const asset = await uploadVendorPublicImage(file);
      form.setValue(type === 'logo' ? 'logoUrl' : 'bannerUrl', asset.url, { shouldDirty: true });
      pushToast({ variant: 'success', title: `${type === 'logo' ? 'Logo' : 'Banner'} uploaded` });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Image upload failed',
        description: extractApiErrorMessage(err),
      });
    } finally {
      setUploadingAsset(null);
    }
  };

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-1/3" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (profileQuery.isError || !v) {
    return (
      <ErrorState
        title="Could not load Vendor Profile"
        onRetry={() => void profileQuery.refetch()}
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-brand-ink">
            {mode === 'settings' ? 'Delivery, Timezone & Policy Settings' : 'Business Profile'}
          </h2>
          <p className="text-xs text-zinc-500">
            Approval status ({v.approvalStatus}) and platform commission rates are governed by Super
            Admin and cannot be modified here.
          </p>
        </div>
        <Badge tone={v.approvalStatus === 'APPROVED' ? 'success' : 'warning'}>
          {v.approvalStatus}
        </Badge>
      </div>

      {form.formState.isDirty && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950"
        >
          <span>You have unsaved changes to your business profile.</span>
          <Button type="button" size="sm" variant="outline" onClick={() => form.reset()}>
            Discard Changes
          </Button>
        </div>
      )}

      {saveMutation.isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {extractApiErrorMessage(saveMutation.error)}
        </div>
      )}

      <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-6">
        <Card className="space-y-4">
          <h3 className="text-base font-bold text-brand-ink">Store Identity &amp; Contact</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Business / Tent House Name"
              error={form.formState.errors.businessName?.message}
              {...form.register('businessName')}
            />
            <Input
              label="Owner Name"
              error={form.formState.errors.ownerName?.message}
              {...form.register('ownerName')}
            />
            <Input
              label="Business Contact Email"
              type="email"
              error={form.formState.errors.contactEmail?.message}
              {...form.register('contactEmail')}
            />
            <Input
              label="Business Contact Phone (10-digit)"
              error={form.formState.errors.contactPhone?.message}
              {...form.register('contactPhone')}
            />
          </div>

          <div>
            <label
              htmlFor="vendor-desc"
              className="mb-1.5 block text-sm font-medium text-brand-ink"
            >
              Storefront Description
            </label>
            <textarea
              id="vendor-desc"
              rows={3}
              className="w-full rounded-xl border border-border-subtle bg-surface-card p-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              {...form.register('description')}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Input
                label="Logo URL"
                placeholder="https://..."
                error={form.formState.errors.logoUrl?.message}
                {...form.register('logoUrl')}
              />
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-primary cursor-pointer hover:underline">
                <Upload className="h-3.5 w-3.5" />
                {uploadingAsset === 'logo' ? 'Uploading…' : 'Upload Logo (Cloudinary)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleImageFile('logo', e.target.files?.[0])}
                />
              </label>
            </div>

            <div className="space-y-2">
              <Input
                label="Store Banner URL"
                placeholder="https://..."
                error={form.formState.errors.bannerUrl?.message}
                {...form.register('bannerUrl')}
              />
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-primary cursor-pointer hover:underline">
                <Upload className="h-3.5 w-3.5" />
                {uploadingAsset === 'banner' ? 'Uploading…' : 'Upload Banner (Cloudinary)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleImageFile('banner', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </Card>

        <Card className="space-y-4">
          <h3 className="text-base font-bold text-brand-ink">Location &amp; Service Coverage</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input
                label="Shop Address Line 1"
                error={form.formState.errors.line1?.message}
                {...form.register('line1')}
              />
            </div>
            <Input
              label="Landmark"
              error={form.formState.errors.landmark?.message}
              {...form.register('landmark')}
            />
            <Input
              label="City"
              error={form.formState.errors.city?.message}
              {...form.register('city')}
            />
            <Input
              label="State"
              error={form.formState.errors.state?.message}
              {...form.register('state')}
            />
            <Input
              label="6-Digit PIN Code"
              error={form.formState.errors.pincode?.message}
              {...form.register('pincode')}
            />
            <Input
              label="Latitude"
              type="number"
              step="any"
              error={form.formState.errors.lat?.message}
              {...form.register('lat')}
            />
            <Input
              label="Longitude"
              type="number"
              step="any"
              error={form.formState.errors.lng?.message}
              {...form.register('lng')}
            />
            <Input
              label="Delivery Radius (km)"
              type="number"
              min={1}
              max={200}
              error={form.formState.errors.serviceRadiusKm?.message}
              {...form.register('serviceRadiusKm')}
            />
            <Input
              label="Business Timezone (IANA)"
              hint="Default: Asia/Kolkata"
              error={form.formState.errors.timezone?.message}
              {...form.register('timezone')}
            />
          </div>
        </Card>

        <Card className="space-y-4">
          <h3 className="text-base font-bold text-brand-ink">
            Delivery Charges, Operating Hours &amp; Policies
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Base Delivery (₹)"
              type="number"
              step="1"
              min={0}
              error={form.formState.errors.baseDeliveryFeeInr?.message}
              {...form.register('baseDeliveryFeeInr')}
            />
            <Input
              label="Per-km Fee (₹)"
              type="number"
              step="1"
              min={0}
              error={form.formState.errors.perKmDeliveryFeeInr?.message}
              {...form.register('perKmDeliveryFeeInr')}
            />
            <Input
              label="Default Install Fee (₹)"
              type="number"
              step="1"
              min={0}
              error={form.formState.errors.defaultInstallationFeeInr?.message}
              {...form.register('defaultInstallationFeeInr')}
            />
            <Input
              label="Advance % (10–100)"
              type="number"
              min={10}
              max={100}
              error={form.formState.errors.advancePaymentPercent?.message}
              {...form.register('advancePaymentPercent')}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Opening Time (HH:MM)"
              error={form.formState.errors.openTime?.message}
              {...form.register('openTime')}
            />
            <Input
              label="Closing Time (HH:MM)"
              error={form.formState.errors.closeTime?.message}
              {...form.register('closeTime')}
            />
            <Input
              label="Setup Policy Note"
              placeholder="e.g. Crew arrives 1 day prior between 9 AM and 6 PM"
              {...form.register('setupPolicyNote')}
            />
            <Input
              label="Pickup Policy Note"
              placeholder="e.g. Equipment dismantled & collected next morning"
              {...form.register('pickupPolicyNote')}
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm font-medium text-brand-ink cursor-pointer">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-primary"
              {...form.register('gstRegistered')}
            />
            Shop is GST Registered (apply configurable GST on taxable rentals)
          </label>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" isLoading={saveMutation.isPending}>
            Save Business Profile
          </Button>
        </div>
      </form>
    </div>
  );
}
