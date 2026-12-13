import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  FileSearch,
  FolderKanban,
  FolderPlus,
  Layers,
  MapPin,
  Settings,
  ShieldCheck,
  Store,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ComingSoonBanner } from '@/components/ui/ComingSoonBanner';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { fetchAdminBookings } from '@/features/bookings/bookingApi';
import { EquipmentImage } from '@/features/marketplace/components/EquipmentImage';
import { fetchReadiness } from '@/lib/axios';
import {
  fetchAdminAnalytics,
  fetchAdminCategories,
  fetchAdminVendors,
  type AdminVendorSummary,
} from './adminApi';
import { formatBpsToPercent } from './adminSchemas';

function defaultDateOffset(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function buildSvgPolylinePoints(
  values: number[],
  width: number,
  height: number,
  padX: number,
  padY: number,
  maxValue: number,
): Array<{ x: number; y: number; val: number }> {
  const usableW = Math.max(1, width - padX * 2);
  const usableH = Math.max(1, height - padY * 2);
  const count = values.length;
  return values.map((val, idx) => {
    const x = count <= 1 ? padX + usableW / 2 : padX + (idx / (count - 1)) * usableW;
    const ratio = maxValue > 0 ? val / maxValue : 0;
    const y = padY + usableH - ratio * usableH;
    return { x, y, val };
  });
}

function pointsToLinePath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  return pts
    .map((p, idx) => {
      if (idx === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      const prev = pts[idx - 1];
      const cx = ((prev.x + p.x) / 2).toFixed(1);
      return `C ${cx} ${prev.y.toFixed(1)}, ${cx} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    })
    .join(' ');
}

function pointsToAreaPath(pts: Array<{ x: number; y: number }>, baseY: number): string {
  if (pts.length === 0) return '';
  const line = pointsToLinePath(pts);
  const last = pts[pts.length - 1];
  const first = pts[0];
  return `${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;
}

function kycStatusBadge(status: AdminVendorSummary['kycVerificationStatus']) {
  if (status === 'VERIFIED') return { label: 'Verified', tone: 'success' as const };
  if (status === 'SUBMITTED') return { label: 'Submitted', tone: 'teal' as const };
  if (status === 'REJECTED') return { label: 'Rejected', tone: 'danger' as const };
  return { label: 'Pending', tone: 'warning' as const };
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [startDate, setStartDate] = useState(defaultDateOffset(-29));
  const [endDate, setEndDate] = useState(defaultDateOffset(0));

  const analyticsQuery = useQuery({
    queryKey: ['admin-analytics', startDate, endDate],
    queryFn: () => fetchAdminAnalytics({ startDate, endDate }),
  });

  const readinessQuery = useQuery({
    queryKey: ['admin-system-readiness'],
    queryFn: fetchReadiness,
    retry: 1,
  });

  const bookingsSummaryQuery = useQuery({
    queryKey: ['admin-dashboard-bookings-summary'],
    queryFn: () => fetchAdminBookings({ page: 1, limit: 5 }),
    retry: 0,
  });

  const pendingQueueQuery = useQuery({
    queryKey: ['admin-dashboard-pending-vendors'],
    queryFn: () => fetchAdminVendors({ approvalStatus: 'PENDING_APPROVAL', page: 1, limit: 5 }),
    retry: 0,
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin-dashboard-categories-count'],
    queryFn: fetchAdminCategories,
    retry: 0,
  });

  const trendSeries = useMemo(() => {
    const raw = analyticsQuery.data?.registrationTrends ?? [];
    return raw.slice(-14);
  }, [analyticsQuery.data?.registrationTrends]);

  if (analyticsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-72 rounded-2xl lg:col-span-5" />
          <Skeleton className="h-72 rounded-2xl lg:col-span-4" />
          <Skeleton className="h-72 rounded-2xl lg:col-span-3" />
        </div>
      </div>
    );
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <ErrorState
        title="Could not load Super Admin analytics"
        onRetry={() => void analyticsQuery.refetch()}
      />
    );
  }

  const { metrics, registrationTrends, recentAuditLogs, defaultCommissionBps } =
    analyticsQuery.data;

  // Real aggregated registration counts for chart window
  const totalWindowCustomers = registrationTrends.reduce((sum, r) => sum + r.customers, 0);
  const totalWindowVendors = registrationTrends.reduce((sum, r) => sum + r.vendors, 0);

  // SVG line chart coordinates
  const svgW = 440;
  const svgH = 190;
  const padX = 28;
  const padY = 20;
  const baseY = svgH - padY;
  const maxTrendValue = Math.max(4, ...trendSeries.map((r) => Math.max(r.customers, r.vendors)));
  const customerPts = buildSvgPolylinePoints(
    trendSeries.map((r) => r.customers),
    svgW,
    svgH,
    padX,
    padY,
    maxTrendValue,
  );
  const vendorPts = buildSvgPolylinePoints(
    trendSeries.map((r) => r.vendors),
    svgW,
    svgH,
    padX,
    padY,
    maxTrendValue,
  );

  // SVG Vendor Status Donut segments (pure real database counts)
  const vendorStatusSlices = [
    {
      label: 'Approved',
      count: metrics.approvedVendors,
      color: '#10B981',
      dotClass: 'bg-emerald-500',
    },
    {
      label: 'Pending',
      count: metrics.pendingApprovalVendors,
      color: '#F59E0B',
      dotClass: 'bg-amber-400',
    },
    {
      label: 'Rejected',
      count: metrics.rejectedVendors ?? 0,
      color: '#EF4444',
      dotClass: 'bg-rose-500',
    },
    {
      label: 'Suspended',
      count: metrics.suspendedVendors ?? 0,
      color: '#8B5CF6',
      dotClass: 'bg-violet-500',
    },
  ];
  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let runningOffset = 0;
  const donutSegments = vendorStatusSlices.map((slice) => {
    const fraction = metrics.totalVendors > 0 ? slice.count / metrics.totalVendors : 0;
    const dashLen = fraction * donutCircumference;
    const seg = {
      ...slice,
      pct:
        metrics.totalVendors > 0 ? ((slice.count / metrics.totalVendors) * 100).toFixed(1) : '0.0',
      dashArray: `${dashLen.toFixed(2)} ${(donutCircumference - dashLen).toFixed(2)}`,
      dashOffset: (-runningOffset).toFixed(2),
    };
    runningOffset += dashLen;
    return seg;
  });

  // Real Bookings & Categories counts (if resolved)
  const bookingsTotal = bookingsSummaryQuery.data?.meta.total;
  const bookingStatusSummary = bookingsSummaryQuery.data?.statusSummary ?? {};
  const activeOrConfirmedBookings =
    (bookingStatusSummary.CONFIRMED ?? 0) +
    (bookingStatusSummary.IN_PROGRESS ?? 0) +
    (bookingStatusSummary.PENDING_VENDOR_APPROVAL ?? 0);
  const pendingPaymentBookings = bookingStatusSummary.PENDING_PAYMENT ?? 0;

  const activeCategoriesCount = categoriesQuery.data
    ? categoriesQuery.data.filter((c) => c.isActive).length
    : null;

  const pendingVendors = pendingQueueQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      {/* Executive Pavilion Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-warm p-5 shadow-xs sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-2/5 opacity-80 sm:block"
          style={{
            backgroundImage: 'url(/images/hero-pavilion.jpg)',
            backgroundSize: 'cover',
            backgroundPosition: 'center right',
            maskImage: 'linear-gradient(to left, rgba(0,0,0,0.9) 25%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.9) 25%, transparent 100%)',
          }}
        />

        <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-primary">
              TentKart Super Admin • Super Admin Console
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink sm:text-3xl">
              Super Admin Dashboard
            </h1>
            <p className="text-xs text-zinc-600 sm:text-sm">
              Platform Governance Overview — live vendor approvals, KYC verification, bookings,
              catalogue footprint, and system readiness.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface-card/95 p-2 shadow-xs backdrop-blur-xs">
            <label className="text-[11px] font-semibold text-zinc-600">
              From{' '}
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="ml-1 h-8 rounded-lg border border-border-subtle bg-surface-canvas px-2 text-xs text-brand-ink"
              />
            </label>
            <label className="text-[11px] font-semibold text-zinc-600">
              To{' '}
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="ml-1 h-8 rounded-lg border border-border-subtle bg-surface-canvas px-2 text-xs text-brand-ink"
              />
            </label>
          </div>
        </div>
      </div>

      {/* 4 Pastel KPI Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="relative overflow-hidden border-emerald-200/80 bg-emerald-50/70 p-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600/12 text-emerald-700">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-600">Vendors</p>
              <p className="mt-0.5 font-mono text-2xl font-extrabold text-brand-ink">
                {metrics.totalVendors}
              </p>
              <p className="mt-1 text-[11px] font-medium text-emerald-800">
                {metrics.approvedVendors} approved • {metrics.pendingApprovalVendors} pending
              </p>
            </div>
          </div>
        </Card>

        <Card className="relative overflow-hidden border-orange-200/80 bg-orange-50/75 p-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary/12 text-brand-primary">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-600">Customers</p>
              <p className="mt-0.5 font-mono text-2xl font-extrabold text-brand-ink">
                {metrics.totalCustomers}
              </p>
              <p className="mt-1 text-[11px] font-medium text-zinc-700">
                {metrics.activeCustomers} active • {metrics.suspendedCustomers} suspended
              </p>
            </div>
          </div>
        </Card>

        <Card className="relative overflow-hidden border-sky-200/80 bg-sky-50/75 p-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-600/12 text-sky-700">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-600">Bookings</p>
              <p className="mt-0.5 font-mono text-2xl font-extrabold text-brand-ink">
                {typeof bookingsTotal === 'number' ? bookingsTotal : '—'}
              </p>
              <p className="mt-1 text-[11px] font-medium text-sky-900">
                {typeof bookingsTotal === 'number'
                  ? `${activeOrConfirmedBookings} active/review • ${pendingPaymentBookings} awaiting payment`
                  : 'Phase 6 booking monitor'}
              </p>
            </div>
          </div>
        </Card>

        <Card className="relative overflow-hidden border-violet-200/80 bg-violet-50/75 p-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600/12 text-violet-700">
              <Layers className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-600">Catalogue &amp; Categories</p>
              <p className="mt-0.5 font-mono text-2xl font-extrabold text-brand-ink">
                {metrics.totalActiveEquipment}
              </p>
              <p className="mt-1 text-[11px] font-medium text-violet-900">
                {metrics.totalActivePackages} packages
                {activeCategoriesCount !== null ? ` • ${activeCategoriesCount} categories` : ''}
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Analytics Row: Registration Trend + Vendor Status Donut + Quick Actions */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Registration Trend SVG Chart */}
        <Card className="flex flex-col justify-between lg:col-span-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
                <TrendingUp className="h-4 w-4 text-brand-primary" />
                Registration Trend
              </h2>
              <p className="text-[11px] text-zinc-500">
                Daily customer &amp; vendor signups (Asia/Kolkata)
              </p>
            </div>
            <span className="rounded-lg border border-border-subtle bg-surface-canvas px-2.5 py-1 font-mono text-[11px] text-zinc-600">
              {analyticsQuery.data.range.startDate} → {analyticsQuery.data.range.endDate}
            </span>
          </div>

          {trendSeries.length === 0 ? (
            <EmptyState
              icon={<Activity className="h-6 w-6" />}
              title="No signups in selected window"
              description="Expand the date range above to inspect registration history."
            />
          ) : (
            <div className="mt-3">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-44 w-full overflow-visible"
                role="img"
                aria-label="Customer and vendor registration trend chart"
              >
                <defs>
                  <linearGradient id="custGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0F766E" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#0F766E" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="vendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#C2410C" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#C2410C" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                  const y = padY + (1 - step) * (svgH - padY * 2);
                  const valLabel = Math.round(maxTrendValue * step);
                  return (
                    <g key={step}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={svgW - padX}
                        y2={y}
                        stroke="#E4E4E7"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={padX - 6}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="10"
                        fill="#71717A"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {valLabel}
                      </text>
                    </g>
                  );
                })}

                <path d={pointsToAreaPath(customerPts, baseY)} fill="url(#custGrad)" />
                <path d={pointsToAreaPath(vendorPts, baseY)} fill="url(#vendGrad)" />

                <path
                  d={pointsToLinePath(customerPts)}
                  fill="none"
                  stroke="#0F766E"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <path
                  d={pointsToLinePath(vendorPts)}
                  fill="none"
                  stroke="#C2410C"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />

                {customerPts.map((pt, i) => (
                  <circle
                    key={`c-${i}`}
                    cx={pt.x}
                    cy={pt.y}
                    r="3"
                    fill="#FFFFFF"
                    stroke="#0F766E"
                    strokeWidth="2"
                  />
                ))}
                {vendorPts.map((pt, i) => (
                  <circle
                    key={`v-${i}`}
                    cx={pt.x}
                    cy={pt.y}
                    r="3"
                    fill="#FFFFFF"
                    stroke="#C2410C"
                    strokeWidth="2"
                  />
                ))}

                {/* X-axis first, middle, last date labels */}
                {[0, Math.floor((trendSeries.length - 1) / 2), trendSeries.length - 1]
                  .filter((idx, pos, arr) => arr.indexOf(idx) === pos)
                  .map((idx) => (
                    <text
                      key={idx}
                      x={customerPts[idx]?.x ?? padX}
                      y={svgH - 2}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#71717A"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {trendSeries[idx]?.date.slice(5)}
                    </text>
                  ))}
              </svg>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-5 border-t border-border-subtle pt-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-brand-secondary" />
                  Customers ({totalWindowCustomers})
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-brand-primary" />
                  Vendors ({totalWindowVendors})
                </span>
              </div>
            </div>
          )}
        </Card>

        {/* Vendor Status SVG Donut Card */}
        <Card className="flex flex-col justify-between lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
              <Store className="h-4 w-4 text-brand-primary" />
              Vendor Status
            </h2>
            <Link
              to="/admin/vendors"
              className="text-xs font-semibold text-brand-primary hover:underline"
            >
              Directory →
            </Link>
          </div>

          <div className="my-4 flex flex-col items-center gap-5 sm:flex-row sm:justify-around">
            <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
              <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r={donutRadius}
                  fill="none"
                  stroke="#F4F4F5"
                  strokeWidth="15"
                />
                {metrics.totalVendors > 0 &&
                  donutSegments.map(
                    (seg) =>
                      seg.count > 0 && (
                        <circle
                          key={seg.label}
                          cx="60"
                          cy="60"
                          r={donutRadius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="15"
                          strokeDasharray={seg.dashArray}
                          strokeDashoffset={seg.dashOffset}
                        />
                      ),
                  )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-xl font-extrabold text-brand-ink">
                  {metrics.totalVendors}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Vendors
                </span>
              </div>
            </div>

            <div className="w-full space-y-2 text-xs sm:w-auto sm:min-w-[160px]">
              {donutSegments.map((seg) => (
                <div key={seg.label} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 font-medium text-zinc-700">
                    <span className={`h-2.5 w-2.5 rounded-full ${seg.dotClass}`} />
                    {seg.label}
                  </span>
                  <span className="font-mono text-zinc-900">
                    <strong>{seg.count}</strong> <span className="text-zinc-500">({seg.pct}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-border-subtle bg-surface-canvas p-2.5 text-[11px]">
            <div>
              <span className="text-zinc-500">MongoDB Topology</span>
              <p className="font-semibold capitalize text-brand-secondary">
                {readinessQuery.data?.database.topology.replace('_', ' ') ?? 'checking...'}
              </p>
            </div>
            <div>
              <span className="text-zinc-500">KYC Storage</span>
              <p className="font-semibold text-brand-ink">
                {readinessQuery.data?.integrationsConfigured.cloudinary
                  ? 'Cloudinary Auth'
                  : 'Fail-Closed (Unset)'}
              </p>
            </div>
          </div>
        </Card>

        {/* Quick Actions 2x2 Grid */}
        <Card className="flex flex-col justify-between lg:col-span-3">
          <div>
            <h2 className="text-sm font-bold text-brand-ink">Quick Actions</h2>
            <p className="text-[11px] text-zinc-500">
              Default fee: {formatBpsToPercent(defaultCommissionBps)} ({defaultCommissionBps} bps)
            </p>
          </div>

          <div className="my-3 grid grid-cols-2 gap-2.5">
            <Link
              to="/admin/vendors/approvals"
              className="group rounded-xl border border-orange-200/70 bg-orange-50/75 p-3 transition hover:border-brand-primary/40"
            >
              <UserPlus className="h-4 w-4 text-brand-primary" />
              <p className="mt-2 text-xs font-bold text-brand-ink">Approve Vendors</p>
              <p className="mt-0.5 text-[11px] text-zinc-600">
                {metrics.pendingApprovalVendors} awaiting review
              </p>
            </Link>

            <Link
              to="/admin/categories"
              className="group rounded-xl border border-emerald-200/70 bg-emerald-50/75 p-3 transition hover:border-emerald-500/40"
            >
              <FolderPlus className="h-4 w-4 text-emerald-700" />
              <p className="mt-2 text-xs font-bold text-brand-ink">Categories</p>
              <p className="mt-0.5 text-[11px] text-zinc-600">Create &amp; order</p>
            </Link>

            <Link
              to="/admin/config"
              className="group rounded-xl border border-sky-200/70 bg-sky-50/75 p-3 transition hover:border-sky-500/40"
            >
              <Settings className="h-4 w-4 text-sky-700" />
              <p className="mt-2 text-xs font-bold text-brand-ink">Platform Config</p>
              <p className="mt-0.5 text-[11px] text-zinc-600">Fees &amp; booking SLA</p>
            </Link>

            <Link
              to="/admin/audit-logs"
              className="group rounded-xl border border-violet-200/70 bg-violet-50/75 p-3 transition hover:border-violet-500/40"
            >
              <FileSearch className="h-4 w-4 text-violet-700" />
              <p className="mt-2 text-xs font-bold text-brand-ink">Audit Logs</p>
              <p className="mt-0.5 text-[11px] text-zinc-600">Security trail</p>
            </Link>
          </div>

          <Link
            to="/admin/bookings"
            className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-canvas px-3 py-2 text-xs font-semibold text-brand-ink hover:bg-zinc-100"
          >
            <span className="flex items-center gap-1.5">
              <FolderKanban className="h-3.5 w-3.5 text-brand-secondary" />
              Booking Oversight Monitor
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-zinc-500" />
          </Link>
        </Card>
      </div>

      {/* Bottom Operational Split: Vendor Approval Queue + KYC Review */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <div className="flex items-center justify-between border-b border-border-subtle pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
                <Store className="h-4 w-4 text-brand-primary" />
                Vendor Approval Queue
              </h2>
              <p className="text-[11px] text-zinc-500">
                Pending vendor registrations awaiting governance review
              </p>
            </div>
            <Link
              to="/admin/vendors/approvals"
              className="text-xs font-semibold text-brand-primary hover:underline"
            >
              View All →
            </Link>
          </div>

          {pendingVendors.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6 text-emerald-600" />}
              title="Approval queue is clear"
              description="No vendor registrations are currently pending approval."
              actionLabel="Browse All Vendors"
              onAction={() => navigate('/admin/vendors')}
            />
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[580px] text-left text-xs">
                <thead>
                  <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2.5 pr-3 font-semibold">Vendor</th>
                    <th className="py-2.5 px-3 font-semibold">Location</th>
                    <th className="py-2.5 px-3 font-semibold">Registered</th>
                    <th className="py-2.5 px-3 font-semibold">KYC Status</th>
                    <th className="py-2.5 pl-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {pendingVendors.map((v) => {
                    const kyc = kycStatusBadge(v.kycVerificationStatus);
                    return (
                      <tr key={v._id} className="hover:bg-surface-canvas/70">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <div className="h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-border-subtle">
                              <EquipmentImage
                                src={null}
                                alt={v.businessName}
                                fallbackHint={v.businessName}
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div>
                              <p className="font-semibold text-brand-ink">{v.businessName}</p>
                              <p className="font-mono text-[10px] text-zinc-500">
                                VND-{v._id.slice(-4).toUpperCase()}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-zinc-700">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-zinc-400" />
                            {v.city}, {v.state}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-600">
                          {new Date(v.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge tone={kyc.tone}>{kyc.label}</Badge>
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <Link
                            to={`/admin/vendors/${v._id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2.5 py-1 text-[11px] font-semibold text-brand-ink hover:bg-zinc-50"
                          >
                            Review →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* KYC Review Summary Card */}
        <Card className="flex flex-col justify-between xl:col-span-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
                <ShieldCheck className="h-4 w-4 text-brand-primary" />
                KYC Review
              </h2>
              <p className="text-[11px] text-zinc-500">Documents pending verification</p>
            </div>
            <Link
              to="/admin/kyc"
              className="text-xs font-semibold text-brand-primary hover:underline"
            >
              View All →
            </Link>
          </div>

          <div className="my-4 space-y-2.5 rounded-xl border border-border-subtle bg-surface-canvas p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium text-zinc-700">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                Pending KYC Review
              </span>
              <span className="font-mono font-bold text-brand-ink">
                {metrics.pendingKycSubmissions}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium text-zinc-700">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                KYC Verified
              </span>
              <span className="font-mono font-bold text-brand-ink">{metrics.verifiedKycCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium text-zinc-700">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                KYC Rejected
              </span>
              <span className="font-mono font-bold text-brand-ink">
                {metrics.rejectedKycCount ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-medium text-zinc-700">
                <span className="h-2.5 w-2.5 rounded-full bg-violet-500" />
                Suspended Vendors
              </span>
              <span className="font-mono font-bold text-brand-ink">
                {metrics.suspendedVendors ?? 0}
              </span>
            </div>
          </div>

          <Link
            to="/admin/kyc"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-brand-primary-hover"
          >
            <ShieldCheck className="h-4 w-4" />
            Review KYC Documents
          </Link>
        </Card>
      </div>

      {/* Future-Phase Financial & Moderation Sections */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ComingSoonBanner
          phaseLabel="Phase 7"
          title="Payments, Webhooks, Vendor Settlements & Refunds"
          description="Live Razorpay payment captures, commission ledger reconciliation, UTR payouts, and refund automation activate in Phase 7."
        />
        <ComingSoonBanner
          phaseLabel="Phase 8"
          title="Complaints & Review Moderation"
          description="Customer dispute ticketing and post-event rating moderation queues activate in Phase 8. Inspect active Phase 6 bookings via Booking Monitor."
        />
      </div>

      {/* Recent Administrative & System Audit Trail */}
      <Card>
        <div className="flex items-center justify-between border-b border-border-subtle pb-3">
          <div>
            <h3 className="text-sm font-bold text-brand-ink">
              Recent Administrative &amp; Security Actions
            </h3>
            <p className="text-xs text-zinc-500">
              Latest redacted audit entries (read-only immutable trail)
            </p>
          </div>
          <Link
            to="/admin/audit-logs"
            className="text-xs font-semibold text-brand-primary hover:underline"
          >
            Explore All Logs →
          </Link>
        </div>

        {recentAuditLogs.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" />}
            title="No audit events yet"
            description="Administrative approvals, KYC reviews, and policy updates appear here."
          />
        ) : (
          <div className="mt-3 divide-y divide-border-subtle text-xs">
            {recentAuditLogs.map((log) => {
              const actor =
                log.actorId && typeof log.actorId === 'object' ? log.actorId.email : log.actorRole;
              return (
                <div
                  key={log._id}
                  className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">{log.action}</Badge>
                    <span className="font-medium text-brand-ink">
                      {log.entityType}
                      {log.entityId ? ` #${log.entityId.slice(-6)}` : ''}
                    </span>
                    <span className="text-zinc-500">by {actor}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-500">
                    {log.requestId && <span>{log.requestId}</span>}
                    <span>{new Date(log.createdAt).toLocaleString()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
