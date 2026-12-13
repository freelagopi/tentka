import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Edit3,
  History,
  Package,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { Skeleton } from '@/components/ui/Skeleton';
import { EquipmentImage } from '@/features/marketplace/components/EquipmentImage';
import { fetchCategories } from '@/features/marketplace/marketplaceApi';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';
import {
  archiveVendorEquipment,
  createVendorEquipment,
  fetchVendorDashboard,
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
  const debouncedQ = useDebouncedValue(q.trim(), 300);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VendorEquipmentItem | null>(null);
  const [specsText, setSpecsText] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<VendorEquipmentItem | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['marketplace-categories'],
    queryFn: fetchCategories,
  });

  const dashboardQuery = useQuery({
    queryKey: ['vendor-dashboard'],
    queryFn: fetchVendorDashboard,
  });

  const listQuery = useQuery({
    queryKey: ['vendor-equipment', debouncedQ, categoryId, status, sort, page],
    queryFn: () =>
      fetchVendorEquipmentList({
        q: debouncedQ || undefined,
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

  const handleExportCsv = () => {
    const items = listQuery.data?.items || [];
    if (items.length === 0) {
      pushToast({ variant: 'info', title: 'No equipment rows to export' });
      return;
    }
    const headers = ['Name', 'Category', 'DailyRateINR', 'DepositINR', 'TotalStock', 'Status'];
    const rows = items.map((item) => {
      const cat =
        typeof item.categoryId === 'string' ? 'Equipment' : item.categoryId?.name || 'Equipment';
      const st = item.isDeleted ? 'Archived' : item.isAvailable ? 'Available' : 'Paused';
      return [
        `"${item.name.replace(/"/g, '""')}"`,
        `"${cat.replace(/"/g, '""')}"`,
        (item.dailyRatePaise / 100).toFixed(2),
        (item.securityDepositPaise / 100).toFixed(2),
        item.totalQuantity,
        st,
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tentkart-equipment-catalogue.csv';
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ variant: 'success', title: `Exported ${items.length} SKU row(s)` });
  };

  const counts = dashboardQuery.data?.counts;
  const warnings = dashboardQuery.data?.inventoryWarnings || [];
  const recentChanges = dashboardQuery.data?.recentCatalogueChanges || [];

  return (
    <div className="space-y-6 pb-8">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-border-subtle bg-surface-warm p-6 shadow-2xs">
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-80 lg:block">
          <img
            src="/images/hero-pavilion.jpg"
            alt=""
            className="h-full w-full object-cover object-center opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#FDF8F2] via-[#FDF8F2]/80 to-transparent" />
        </div>

        <div className="relative z-10 max-w-3xl space-y-3">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-brand-primary">
            {dashboardQuery.data?.vendor.businessName || 'INVENTORY CATALOGUE'}
          </span>
          <h2 className="text-2xl font-extrabold text-brand-ink sm:text-3xl">
            Equipment Catalogue
          </h2>
          <p className="text-xs text-zinc-600">
            Manage rental SKUs, buffer days, security deposits, and concurrency-safe stock levels.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Add Equipment
            </Button>
            <Button variant="outline" size="sm" className="bg-white/95" onClick={handleExportCsv}>
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <div className="relative min-w-52 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
              <input
                type="text"
                aria-label="Search vendor equipment"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search equipment..."
                className="h-9 w-full rounded-xl border border-border-subtle bg-white pl-9 pr-3 text-xs focus:border-brand-primary focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 4 Pastel Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3.5 border-teal-100 bg-teal-50/55 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-brand-secondary shadow-2xs">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-2xl font-extrabold text-brand-ink">
              {counts?.totalActiveEquipment ?? listQuery.data?.meta.total ?? 0}
            </p>
            <p className="text-xs text-zinc-600">Total Active SKUs</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 border-emerald-100 bg-emerald-50/55 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-2xs">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-2xl font-extrabold text-brand-ink">
              {counts?.availableEquipmentCount ?? 0}
            </p>
            <p className="text-xs text-zinc-600">Available for Booking</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 border-orange-100 bg-orange-50/55 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-brand-primary shadow-2xs">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-2xl font-extrabold text-brand-ink">
              {counts?.unavailableEquipmentCount ?? 0}
            </p>
            <p className="text-xs text-zinc-600">Paused / Unavailable</p>
          </div>
        </Card>

        <Card className="flex items-center gap-3.5 border-violet-100 bg-violet-50/55 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-violet-700 shadow-2xs">
            <Archive className="h-5 w-5" />
          </div>
          <div>
            <p className="font-mono text-2xl font-extrabold text-brand-ink">
              {counts?.archivedEquipmentCount ?? 0}
            </p>
            <p className="text-xs text-zinc-600">Archived Items</p>
          </div>
        </Card>
      </div>

      {/* Category Filter Pills + Status/Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setCategoryId('');
              setPage(1);
            }}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              categoryId === ''
                ? 'bg-brand-primary text-white'
                : 'border border-border-subtle bg-surface-card text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            All Categories
          </button>
          {categoriesQuery.data?.map((c) => (
            <button
              key={c._id}
              type="button"
              onClick={() => {
                setCategoryId(c._id);
                setPage(1);
              }}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                categoryId === c._id
                  ? 'bg-brand-primary text-white'
                  : 'border border-border-subtle bg-surface-card text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-medium"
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
            className="h-9 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-medium"
          >
            <option value="newest">Sort: Recently Updated</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="rate_asc">Sort: Rate Low–High</option>
            <option value="rate_desc">Sort: Rate High–Low</option>
            <option value="stock_asc">Sort: Lowest Stock</option>
          </select>
        </div>
      </div>

      {/* Catalogue Table + Real Quick Insights Sidebar */}
      <div className="grid gap-6 xl:grid-cols-[1fr_310px] xl:items-start">
        <div className="min-w-0 space-y-4">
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
              {/* Desktop Table */}
              <Card className="hidden overflow-x-auto p-0 md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle bg-surface-canvas text-zinc-500">
                      <th className="px-4 py-3 font-semibold">Equipment</th>
                      <th className="px-4 py-3 font-semibold">Category</th>
                      <th className="px-4 py-3 font-semibold">Daily Rate</th>
                      <th className="px-4 py-3 font-semibold">Inventory</th>
                      <th className="px-4 py-3 font-semibold">Buffers</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {listQuery.data.items.map((item) => {
                      const catName =
                        typeof item.categoryId === 'string'
                          ? 'Equipment'
                          : item.categoryId?.name || 'Equipment';
                      return (
                        <tr key={item._id} className="hover:bg-zinc-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="h-11 w-14 shrink-0 overflow-hidden rounded-lg bg-zinc-100">
                                <EquipmentImage
                                  src={item.images?.[0]?.url}
                                  alt={item.name}
                                  fallbackHint={`${catName} ${item.name}`}
                                  className="h-full w-full"
                                />
                              </div>
                              <div>
                                <p className="font-bold text-brand-ink">{item.name}</p>
                                <p className="text-[11px] text-zinc-500">
                                  Min {item.minOrderQuantity} {item.unitLabel} • Dep{' '}
                                  {formatPaiseToINR(item.securityDepositPaise)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone="primary">{catName}</Badge>
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-brand-ink">
                            {formatPaiseToINR(item.dailyRatePaise)}
                            <span className="font-sans font-normal text-zinc-500">/day</span>
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-brand-ink">
                            {item.totalQuantity}
                          </td>
                          <td className="px-4 py-3 text-zinc-600">
                            {item.setupBufferDays}d / {item.pickupBufferDays}d
                          </td>
                          <td className="px-4 py-3">
                            {item.isDeleted ? (
                              <Badge tone="danger">Archived</Badge>
                            ) : item.isAvailable ? (
                              <Badge tone="success">Available</Badge>
                            ) : (
                              <Badge tone="warning">Paused</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {!item.isDeleted && (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openEditModal(item)}
                                >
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
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Card>

              {/* Mobile Stacked Cards */}
              <div className="grid gap-3 md:hidden">
                {listQuery.data.items.map((item) => {
                  const catName =
                    typeof item.categoryId === 'string'
                      ? 'Equipment'
                      : item.categoryId?.name || 'Equipment';
                  return (
                    <Card key={item._id} className="space-y-3 p-4">
                      <div className="flex items-start gap-3">
                        <div className="h-16 w-20 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
                          <EquipmentImage
                            src={item.images?.[0]?.url}
                            alt={item.name}
                            fallbackHint={`${catName} ${item.name}`}
                            className="h-full w-full"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <Badge tone="primary">{catName}</Badge>
                          <h3 className="font-bold text-brand-ink">{item.name}</h3>
                          <p className="text-xs text-zinc-500">
                            Stock {item.totalQuantity} • {item.setupBufferDays}d/
                            {item.pickupBufferDays}d buffer
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between border-t border-border-subtle pt-3">
                        <span className="tabular-nums-money font-bold text-brand-ink">
                          {formatPaiseToINR(item.dailyRatePaise)}/day
                        </span>
                        {!item.isDeleted && (
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" onClick={() => openEditModal(item)}>
                              <Edit3 className="h-3.5 w-3.5" /> Edit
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

              <PaginationBar
                page={listQuery.data.meta.page}
                totalPages={listQuery.data.meta.totalPages}
                totalItems={listQuery.data.meta.total}
                onPageChange={setPage}
              />
            </div>
          ) : (
            <EmptyState
              title="No equipment matches this view"
              description="Add rental chairs, tents, shamianas, lighting, or generators to your shop catalogue."
              actionLabel="Add First Equipment"
              onAction={openCreateModal}
            />
          )}
        </div>

        {/* Quick Insights Sidebar (100% Real DB Data Only) */}
        <aside className="space-y-4">
          <Card className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-brand-ink">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Low Stock Alerts
              </h3>
              <Link
                to="/vendor/calendar"
                className="text-xs font-semibold text-brand-primary hover:underline"
              >
                Calendar →
              </Link>
            </div>
            {warnings.length === 0 ? (
              <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
                All active items have healthy stock across the next 14 days.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {warnings.slice(0, 4).map((w) => (
                  <li
                    key={w.equipmentId}
                    className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5"
                  >
                    <p className="font-semibold text-brand-ink">{w.equipmentName}</p>
                    <p className="mt-0.5 text-[11px] text-amber-900">{w.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-3 p-4">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-brand-ink">
              <History className="h-4 w-4 text-brand-secondary" />
              Recent Catalogue Activity
            </h3>
            {recentChanges.length === 0 ? (
              <p className="text-xs text-zinc-500">No recent catalogue edits recorded.</p>
            ) : (
              <ul className="divide-y divide-border-subtle text-xs">
                {recentChanges.slice(0, 5).map((ch, idx) => (
                  <li key={`${ch.entityId}-${idx}`} className="py-2">
                    <p className="font-semibold text-brand-ink">
                      {ch.label || ch.action.replace(/_/g, ' ')}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {new Date(ch.createdAt).toLocaleDateString('en-IN')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>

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
              className="w-full rounded-xl border border-border-subtle p-2.5 font-mono text-xs"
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

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archiveMutation.mutate(archiveTarget._id)}
        title="Archive Equipment Item?"
        description={`Confirm archiving "${archiveTarget?.name || ''}"? Archiving removes it from discovery while preserving historical ledger references (blocked if active holds or future reservations exist).`}
        confirmLabel="Confirm Archive"
        isLoading={archiveMutation.isPending}
      />
    </div>
  );
}
