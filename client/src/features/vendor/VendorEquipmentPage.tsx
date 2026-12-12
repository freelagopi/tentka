import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Edit3, Plus, Search, Upload } from 'lucide-react';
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
import { EquipmentImage } from '@/features/marketplace/components/EquipmentImage';
import { fetchCategories } from '@/features/marketplace/marketplaceApi';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';
import {
  archiveVendorEquipment,
  createVendorEquipment,
  fetchVendorEquipmentList,
  updateVendorEquipment,
  uploadVendorPublicImage,
  VendorEquipmentItem,
} from './vendorApi';
import { equipmentFormSchema } from './vendorSchemas';

type EquipmentFormValues = z.infer<typeof equipmentFormSchema>;

export function VendorEquipmentPage() {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<'active' | 'unavailable' | 'archived' | 'all'>('active');
  const [sort, setSort] = useState<'newest' | 'name' | 'rate_asc' | 'rate_desc' | 'stock_asc'>(
    'newest',
  );
  const [page, setPage] = useState(1);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VendorEquipmentItem | null>(null);
  const [specsText, setSpecsText] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<VendorEquipmentItem | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['marketplace-categories'],
    queryFn: fetchCategories,
  });

  const listQuery = useQuery({
    queryKey: ['vendor-equipment', q, categoryId, status, sort, page],
    queryFn: () =>
      fetchVendorEquipmentList({
        q: q || undefined,
        categoryId: categoryId || undefined,
        status,
        sort,
        page,
        limit: 10,
      }),
  });

  const form = useForm<EquipmentFormValues>({
    resolver: zodResolver(equipmentFormSchema),
    defaultValues: {
      categoryId: '',
      name: '',
      description: '',
      imageUrl: '',
      totalQuantity: 10,
      dailyRateInr: 500,
      securityDepositInr: 200,
      installationChargeInr: 0,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Piece',
      isAvailable: true,
    },
  });

  const openCreateModal = () => {
    setEditingItem(null);
    setSpecsText('');
    form.reset({
      categoryId: categoriesQuery.data?.[0]?._id || '',
      name: '',
      description: '',
      imageUrl: '',
      totalQuantity: 10,
      dailyRateInr: 500,
      securityDepositInr: 200,
      installationChargeInr: 0,
      setupBufferDays: 1,
      pickupBufferDays: 1,
      minOrderQuantity: 1,
      unitLabel: 'Piece',
      isAvailable: true,
    });
    setEditorOpen(true);
  };

  const openEditModal = (item: VendorEquipmentItem) => {
    setEditingItem(item);
    const catId = typeof item.categoryId === 'string' ? item.categoryId : item.categoryId._id;
    setSpecsText(item.specifications.map((s) => `${s.key}: ${s.value}`).join('\n'));
    form.reset({
      categoryId: catId,
      name: item.name,
      description: item.description,
      imageUrl: item.images?.[0]?.url || '',
      totalQuantity: item.totalQuantity,
      dailyRateInr: item.dailyRatePaise / 100,
      securityDepositInr: item.securityDepositPaise / 100,
      installationChargeInr: item.installationChargePaise / 100,
      setupBufferDays: item.setupBufferDays,
      pickupBufferDays: item.pickupBufferDays,
      minOrderQuantity: item.minOrderQuantity,
      unitLabel: item.unitLabel,
      isAvailable: item.isAvailable,
    });
    setEditorOpen(true);
  };

  const parseSpecifications = () =>
    specsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const idx = line.indexOf(':');
        if (idx === -1) return { key: 'Detail', value: line };
        return { key: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
      })
      .filter((s) => s.key && s.value);

  const saveMutation = useMutation({
    mutationFn: async (vals: EquipmentFormValues) => {
      const payload = {
        categoryId: vals.categoryId,
        name: vals.name,
        description: vals.description,
        specifications: parseSpecifications(),
        images: vals.imageUrl
          ? [{ publicId: `eq-${Date.now()}`, url: vals.imageUrl, isPrimary: true }]
          : [],
        totalQuantity: vals.totalQuantity,
        dailyRatePaise: Math.round(vals.dailyRateInr * 100),
        securityDepositPaise: Math.round(vals.securityDepositInr * 100),
        installationChargePaise: Math.round(vals.installationChargeInr * 100),
        setupBufferDays: vals.setupBufferDays,
        pickupBufferDays: vals.pickupBufferDays,
        minOrderQuantity: vals.minOrderQuantity,
        unitLabel: vals.unitLabel,
        isAvailable: vals.isAvailable,
      };
      if (editingItem) {
        return updateVendorEquipment(editingItem._id, payload);
      }
      return createVendorEquipment(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['vendor-equipment'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      setEditorOpen(false);
      pushToast({
        variant: 'success',
        title: editingItem ? 'Equipment updated' : 'Equipment added to catalogue',
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: archiveVendorEquipment,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['vendor-equipment'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      setArchiveTarget(null);
      pushToast({ variant: 'info', title: 'Equipment archived cleanly' });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Cannot archive equipment',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const handleUploadImage = async (file?: File) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const asset = await uploadVendorPublicImage(file);
      form.setValue('imageUrl', asset.url, { shouldDirty: true });
      pushToast({ variant: 'success', title: 'Equipment image uploaded' });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Image upload failed',
        description: extractApiErrorMessage(err),
      });
    } finally {
      setUploadingImage(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-brand-ink">Equipment Catalogue</h2>
          <p className="text-xs text-zinc-500">
            Manage rental SKUs, buffer days, deposits, and concurrency-safe stock levels.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Add Equipment
        </Button>
      </div>

      {/* Filters Toolbar */}
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            aria-label="Search vendor equipment"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search equipment name..."
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface-canvas pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          />
        </div>

        <select
          aria-label="Filter by category"
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
            setPage(1);
          }}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="">All Categories</option>
          {categoriesQuery.data?.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as typeof status);
            setPage(1);
          }}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="active">Status: Active</option>
          <option value="unavailable">Status: Paused / Unavailable</option>
          <option value="archived">Status: Archived</option>
          <option value="all">Status: All</option>
        </select>

        <select
          aria-label="Sort equipment"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="newest">Sort: Recently Updated</option>
          <option value="name">Sort: Name (A–Z)</option>
          <option value="rate_asc">Sort: Rate Low–High</option>
          <option value="rate_desc">Sort: Rate High–Low</option>
          <option value="stock_asc">Sort: Lowest Stock</option>
        </select>
      </Card>

      {/* Catalogue Listing */}
      {listQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : listQuery.isError ? (
        <ErrorState
          title="Unable to load equipment catalogue"
          onRetry={() => void listQuery.refetch()}
        />
      ) : listQuery.data && listQuery.data.items.length > 0 ? (
        <div className="space-y-4">
          <div className="grid gap-4">
            {listQuery.data.items.map((item) => {
              const catName =
                typeof item.categoryId === 'string'
                  ? 'Equipment'
                  : item.categoryId?.name || 'Equipment';
              return (
                <Card
                  key={item._id}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-4">
                    <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
                      <EquipmentImage
                        src={item.images?.[0]?.url}
                        alt={item.name}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase text-brand-primary">
                          {catName}
                        </span>
                        {item.isDeleted ? (
                          <Badge tone="danger">Archived</Badge>
                        ) : item.isAvailable ? (
                          <Badge tone="success">Active</Badge>
                        ) : (
                          <Badge tone="warning">Paused</Badge>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-brand-ink">{item.name}</h3>
                      <p className="text-xs text-zinc-500">
                        Stock: <strong>{item.totalQuantity}</strong> {item.unitLabel}(s) • Min
                        order: {item.minOrderQuantity} • Buffers: {item.setupBufferDays}d setup /{' '}
                        {item.pickupBufferDays}d pickup
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
                    <div className="text-right">
                      <p className="tabular-nums-money text-base font-bold text-brand-ink">
                        {formatPaiseToINR(item.dailyRatePaise)}
                        <span className="font-sans text-xs font-normal text-zinc-500">/day</span>
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Deposit: {formatPaiseToINR(item.securityDepositPaise)}
                      </p>
                    </div>

                    {!item.isDeleted && (
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => openEditModal(item)}>
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Archive ${item.name}`}
                          onClick={() => setArchiveTarget(item)}
                        >
                          <Archive className="h-3.5 w-3.5 text-red-700" />
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {listQuery.data.meta.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-xs text-zinc-600">
                Page {listQuery.data.meta.page} of {listQuery.data.meta.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= listQuery.data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          title="No equipment matches this view"
          description="Add rental chairs, tents, shamianas, lighting, or generators to your shop catalogue."
          actionLabel="Add First Equipment"
          onAction={openCreateModal}
        />
      )}

      {/* Add / Edit Equipment Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : 'Add Equipment SKU'}
        description="Prices entered in INR are stored server-side in integer paise. Stock reductions are checked against active holds & confirmed reservations."
        maxWidthClass="max-w-2xl"
      >
        {saveMutation.isError && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
          >
            {extractApiErrorMessage(saveMutation.error)}
          </div>
        )}

        <form
          onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))}
          className="max-h-[75vh] space-y-4 overflow-y-auto pr-1"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="eq-cat" className="mb-1.5 block text-sm font-medium text-brand-ink">
                Category
              </label>
              <select
                id="eq-cat"
                className="h-10 w-full rounded-xl border border-border-subtle bg-surface-card px-3 text-sm"
                {...form.register('categoryId')}
              >
                <option value="">Select category…</option>
                {categoriesQuery.data?.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {form.formState.errors.categoryId?.message && (
                <p className="mt-1 text-xs text-red-700">
                  {form.formState.errors.categoryId.message}
                </p>
              )}
            </div>

            <Input
              label="Unit Label"
              placeholder="Chair / Tent / Rig / Set"
              error={form.formState.errors.unitLabel?.message}
              {...form.register('unitLabel')}
            />
          </div>

          <Input
            label="Equipment Name"
            placeholder="e.g. German Waterproof Pagoda Tent (20x20 ft)"
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />

          <div>
            <label htmlFor="eq-desc" className="mb-1.5 block text-sm font-medium text-brand-ink">
              Description
            </label>
            <textarea
              id="eq-desc"
              rows={2}
              className="w-full rounded-xl border border-border-subtle p-2.5 text-sm"
              {...form.register('description')}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Image URL"
              placeholder="https://..."
              error={form.formState.errors.imageUrl?.message}
              {...form.register('imageUrl')}
            />
            <div className="flex flex-col justify-end gap-2">
              <label className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-xs font-medium text-brand-ink hover:bg-zinc-100 cursor-pointer">
                <Upload className="h-3.5 w-3.5 text-brand-primary" />
                {uploadingImage ? 'Uploading…' : 'Upload Photo (Cloudinary)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadImage(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          {form.watch('imageUrl') && (
            <div className="h-28 w-44 overflow-hidden rounded-xl border border-border-subtle">
              <EquipmentImage
                src={form.watch('imageUrl')}
                alt="Preview"
                className="h-full w-full"
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Total Physical Stock"
              type="number"
              min={0}
              error={form.formState.errors.totalQuantity?.message}
              {...form.register('totalQuantity')}
            />
            <Input
              label="Min Order Quantity"
              type="number"
              min={1}
              error={form.formState.errors.minOrderQuantity?.message}
              {...form.register('minOrderQuantity')}
            />
            <Input
              label="Daily Rate (₹)"
              type="number"
              min={1}
              step="1"
              error={form.formState.errors.dailyRateInr?.message}
              {...form.register('dailyRateInr')}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Input
              label="Security Deposit (₹)"
              type="number"
              min={0}
              {...form.register('securityDepositInr')}
            />
            <Input
              label="Install Fee (₹)"
              type="number"
              min={0}
              {...form.register('installationChargeInr')}
            />
            <Input
              label="Setup Buffer (days)"
              type="number"
              min={0}
              max={14}
              {...form.register('setupBufferDays')}
            />
            <Input
              label="Pickup Buffer (days)"
              type="number"
              min={0}
              max={14}
              {...form.register('pickupBufferDays')}
            />
          </div>

          <div>
            <label htmlFor="eq-specs" className="mb-1 block text-xs font-medium text-brand-ink">
              Specifications (one per line as Key: Value)
            </label>
            <textarea
              id="eq-specs"
              rows={2}
              value={specsText}
              onChange={(e) => setSpecsText(e.target.value)}
              placeholder={'Footprint: 20 x 20 ft\nCapacity: 60 Seated'}
              className="w-full rounded-xl border border-border-subtle p-2.5 text-xs font-mono"
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-primary"
              {...form.register('isAvailable')}
            />
            Available for discovery &amp; bookings
          </label>

          <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={saveMutation.isPending}>
              {editingItem ? 'Save Changes' : 'Create Equipment'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Archive Confirmation Modal */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Archive Equipment Item?"
        description="Archiving removes the item from discovery while preserving historical ledger references. Blocked if active holds, future reservations, or active packages exist."
      >
        <div className="space-y-4">
          <p className="text-sm text-zinc-700">
            Confirm archiving <strong>{archiveTarget?.name}</strong>?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setArchiveTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={archiveMutation.isPending}
              onClick={() => archiveTarget && archiveMutation.mutate(archiveTarget._id)}
            >
              Confirm Archive
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
