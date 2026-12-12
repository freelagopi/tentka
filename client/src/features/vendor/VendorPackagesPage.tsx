import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Calendar, Edit3, Package, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';
import {
  archiveVendorPackage,
  createVendorPackage,
  fetchVendorEquipmentList,
  fetchVendorPackageAvailability,
  fetchVendorPackages,
  updateVendorPackage,
  VendorPackageItem,
} from './vendorApi';
import { packageFormSchema } from './vendorSchemas';

type PackageFormValues = z.infer<typeof packageFormSchema>;

function defaultDateOffset(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function VendorPackagesPage() {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [status, setStatus] = useState<'active' | 'inactive' | 'archived' | 'all'>('active');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<VendorPackageItem | null>(null);
  const [selectedLines, setSelectedLines] = useState<
    Array<{ equipmentId: string; quantity: number }>
  >([]);
  const [previewPkg, setPreviewPkg] = useState<VendorPackageItem | null>(null);
  const [previewStart, setPreviewStart] = useState(defaultDateOffset(7));
  const [previewEnd, setPreviewEnd] = useState(defaultDateOffset(8));

  const packagesQuery = useQuery({
    queryKey: ['vendor-packages', status],
    queryFn: () => fetchVendorPackages({ status, limit: 20 }),
  });

  const equipmentQuery = useQuery({
    queryKey: ['vendor-equipment-for-packages'],
    queryFn: () => fetchVendorEquipmentList({ status: 'active', limit: 50 }),
  });

  const availabilityPreviewQuery = useQuery({
    queryKey: ['vendor-pkg-availability', previewPkg?._id, previewStart, previewEnd],
    queryFn: () =>
      fetchVendorPackageAvailability(previewPkg!._id, {
        startDate: previewStart,
        endDate: previewEnd,
        quantity: 1,
      }),
    enabled: Boolean(previewPkg),
  });

  const form = useForm<PackageFormValues>({
    resolver: zodResolver(packageFormSchema),
    defaultValues: {
      name: '',
      eventType: 'Wedding',
      guestCapacity: 150,
      description: '',
      imageUrl: '',
      packageDailyRateInr: 12000,
      installationChargeInr: 1500,
      securityDepositInr: 4000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      isActive: true,
    },
  });

  const openCreateModal = () => {
    setEditingPkg(null);
    const firstEqId = equipmentQuery.data?.items?.[0]?._id || '';
    setSelectedLines(firstEqId ? [{ equipmentId: firstEqId, quantity: 1 }] : []);
    form.reset({
      name: '',
      eventType: 'Wedding',
      guestCapacity: 150,
      description: '',
      imageUrl: '',
      packageDailyRateInr: 12000,
      installationChargeInr: 1500,
      securityDepositInr: 4000,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      isActive: true,
    });
    setEditorOpen(true);
  };

  const openEditModal = (pkg: VendorPackageItem) => {
    setEditingPkg(pkg);
    setSelectedLines(
      pkg.items.map((i) => ({
        equipmentId: typeof i.equipmentId === 'string' ? i.equipmentId : i.equipmentId._id,
        quantity: i.quantity,
      })),
    );
    form.reset({
      name: pkg.name,
      eventType: pkg.eventType,
      guestCapacity: pkg.guestCapacity,
      description: pkg.description,
      imageUrl: pkg.images?.[0]?.url || '',
      packageDailyRateInr: pkg.packageDailyRatePaise / 100,
      installationChargeInr: pkg.installationChargePaise / 100,
      securityDepositInr: pkg.securityDepositPaise / 100,
      setupBufferDays: pkg.setupBufferDays,
      pickupBufferDays: pkg.pickupBufferDays,
      isActive: pkg.isActive,
    });
    setEditorOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (vals: PackageFormValues) => {
      const payload = {
        name: vals.name,
        eventType: vals.eventType,
        guestCapacity: vals.guestCapacity,
        description: vals.description,
        images: vals.imageUrl ? [{ publicId: `pkg-${Date.now()}`, url: vals.imageUrl }] : [],
        items: selectedLines,
        packageDailyRatePaise: Math.round(vals.packageDailyRateInr * 100),
        installationChargePaise: Math.round(vals.installationChargeInr * 100),
        securityDepositPaise: Math.round(vals.securityDepositInr * 100),
        setupBufferDays: vals.setupBufferDays,
        pickupBufferDays: vals.pickupBufferDays,
        isActive: vals.isActive,
      };
      if (editingPkg) return updateVendorPackage(editingPkg._id, payload);
      return createVendorPackage(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['vendor-packages'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      setEditorOpen(false);
      pushToast({
        variant: 'success',
        title: editingPkg ? 'Package updated' : 'Event package created',
      });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (pkg: VendorPackageItem) =>
      updateVendorPackage(pkg._id, { isActive: !pkg.isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['vendor-packages'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: archiveVendorPackage,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['vendor-packages'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      pushToast({ variant: 'info', title: 'Package archived' });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-brand-ink">Event Packages</h2>
          <p className="text-xs text-zinc-500">
            Bundle your shop equipment. Duplicate SKUs aggregate cleanly and availability uses your
            inventory read engine.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter package status"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="h-10 rounded-xl border border-border-subtle bg-surface-card px-3 text-sm"
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Create Package
          </Button>
        </div>
      </div>

      {packagesQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      ) : packagesQuery.isError ? (
        <ErrorState
          title="Could not load event packages"
          onRetry={() => void packagesQuery.refetch()}
        />
      ) : packagesQuery.data && packagesQuery.data.items.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {packagesQuery.data.items.map((pkg) => (
            <Card key={pkg._id} className="flex flex-col justify-between gap-4 p-5">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge tone="primary">
                      <Package className="h-3 w-3" />
                      {pkg.eventType} • {pkg.guestCapacity} Guests
                    </Badge>
                    <h3 className="mt-2 text-lg font-bold text-brand-ink">{pkg.name}</h3>
                  </div>
                  <Badge tone={pkg.isDeleted ? 'danger' : pkg.isActive ? 'success' : 'warning'}>
                    {pkg.isDeleted ? 'Archived' : pkg.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>

                <p className="text-xs text-zinc-600">{pkg.description}</p>

                <div className="rounded-xl border border-border-subtle bg-surface-canvas p-3 text-xs">
                  <ul className="space-y-1">
                    {pkg.items.map((line, i) => {
                      const eqName =
                        typeof line.equipmentId === 'string'
                          ? line.equipmentId
                          : line.equipmentId?.name || 'Equipment';
                      return (
                        <li key={`${eqName}-${i}`} className="flex justify-between">
                          <span>{eqName}</span>
                          <span className="font-semibold">× {line.quantity}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                <span className="tabular-nums-money text-base font-bold text-brand-ink">
                  {formatPaiseToINR(pkg.packageDailyRatePaise)}
                  <span className="font-sans text-xs font-normal text-zinc-500">/day</span>
                </span>

                {!pkg.isDeleted && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setPreviewPkg(pkg)}>
                      <Calendar className="h-3.5 w-3.5" />
                      Availability
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => openEditModal(pkg)}>
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleActiveMutation.mutate(pkg)}
                    >
                      {pkg.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Archive ${pkg.name}`}
                      onClick={() => archiveMutation.mutate(pkg._id)}
                    >
                      <Archive className="h-3.5 w-3.5 text-red-700" />
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No event packages yet"
          description="Group tents, chairs, lighting, and stages into easy-to-book event bundles."
          actionLabel="Create Package"
          onAction={openCreateModal}
        />
      )}

      {/* Package Editor Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingPkg ? `Edit ${editingPkg.name}` : 'Create Event Package'}
        maxWidthClass="max-w-2xl"
      >
        {saveMutation.isError && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            {extractApiErrorMessage(saveMutation.error)}
          </div>
        )}
        <form
          onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))}
          className="max-h-[75vh] space-y-4 overflow-y-auto pr-1"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Package Name"
              error={form.formState.errors.name?.message}
              {...form.register('name')}
            />
            <Input
              label="Event Type"
              placeholder="Wedding / Corporate / Haldi"
              error={form.formState.errors.eventType?.message}
              {...form.register('eventType')}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Guest Capacity"
              type="number"
              min={1}
              {...form.register('guestCapacity')}
            />
            <Input
              label="Package Daily Rate (₹)"
              type="number"
              min={1}
              {...form.register('packageDailyRateInr')}
            />
            <Input label="Image URL" placeholder="https://..." {...form.register('imageUrl')} />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Input
              label="Install Fee (₹)"
              type="number"
              min={0}
              {...form.register('installationChargeInr')}
            />
            <Input
              label="Deposit (₹)"
              type="number"
              min={0}
              {...form.register('securityDepositInr')}
            />
            <Input
              label="Setup Buffer (d)"
              type="number"
              min={0}
              max={14}
              {...form.register('setupBufferDays')}
            />
            <Input
              label="Pickup Buffer (d)"
              type="number"
              min={0}
              max={14}
              {...form.register('pickupBufferDays')}
            />
          </div>

          {/* Equipment Bundle Rows */}
          <div className="space-y-2 rounded-xl border border-border-subtle bg-surface-canvas p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-zinc-600">Included Equipment</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const firstId = equipmentQuery.data?.items?.[0]?._id || '';
                  if (firstId) {
                    setSelectedLines((prev) => [...prev, { equipmentId: firstId, quantity: 1 }]);
                  }
                }}
              >
                + Add Line
              </Button>
            </div>
            {selectedLines.map((line, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  value={line.equipmentId}
                  onChange={(e) => {
                    const next = [...selectedLines];
                    next[idx] = { ...next[idx], equipmentId: e.target.value };
                    setSelectedLines(next);
                  }}
                  className="h-9 flex-1 rounded-lg border border-border-subtle bg-white px-2 text-xs"
                >
                  {equipmentQuery.data?.items.map((eq) => (
                    <option key={eq._id} value={eq._id}>
                      {eq.name} (Stock: {eq.totalQuantity})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...selectedLines];
                    next[idx] = { ...next[idx], quantity: Math.max(1, Number(e.target.value)) };
                    setSelectedLines(next);
                  }}
                  className="h-9 w-20 rounded-lg border border-border-subtle bg-white px-2 text-xs"
                />
                {selectedLines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={saveMutation.isPending}>
              {editingPkg ? 'Save Package' : 'Create Package'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Availability Preview Modal */}
      <Modal
        open={Boolean(previewPkg)}
        onClose={() => setPreviewPkg(null)}
        title={`Availability Preview: ${previewPkg?.name || ''}`}
        description="Calculated live via computeBatchAvailability including package and item buffer days."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Event Start"
              type="date"
              value={previewStart}
              onChange={(e) => setPreviewStart(e.target.value)}
            />
            <Input
              label="Event End"
              type="date"
              min={previewStart}
              value={previewEnd}
              onChange={(e) => setPreviewEnd(e.target.value)}
            />
          </div>

          {availabilityPreviewQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : availabilityPreviewQuery.isError ? (
            <ErrorState message={extractApiErrorMessage(availabilityPreviewQuery.error)} />
          ) : availabilityPreviewQuery.data ? (
            <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-canvas p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Available Bundles</span>
                <Badge
                  tone={
                    availabilityPreviewQuery.data.availablePackageQuantity > 0
                      ? 'success'
                      : 'danger'
                  }
                >
                  {availabilityPreviewQuery.data.availablePackageQuantity} pack(s) ready
                </Badge>
              </div>
              {availabilityPreviewQuery.data.bottleneckItem && (
                <p className="text-zinc-600">
                  Bottleneck SKU:{' '}
                  <strong>{availabilityPreviewQuery.data.bottleneckItem.name}</strong> (
                  {availabilityPreviewQuery.data.bottleneckItem.availableUnits} units available /{' '}
                  {availabilityPreviewQuery.data.bottleneckItem.requiredPerPackage} needed per pack)
                </p>
              )}
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
