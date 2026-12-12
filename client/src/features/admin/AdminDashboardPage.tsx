import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BadgeCheck,
  Clock,
  FolderKanban,
  Package,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { fetchReadiness } from '@/lib/axios';
import { fetchAdminAnalytics } from './adminApi';
import { formatBpsToPercent } from './adminSchemas';

function defaultDateOffset(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function AdminDashboardPage() {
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

  if (analyticsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-64 w-full" />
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
  const maxTrendValue = Math.max(
    1,
    ...registrationTrends.map((t) => Math.max(t.customers, t.vendors)),
  );

  return (
    <div className="space-y-6">
      {/* Header + Date Filter */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Badge tone="primary">Phase 5 Governance Active</Badge>
          <h2 className="mt-2 text-2xl font-bold text-brand-ink">Platform Governance Overview</h2>
          <p className="text-sm text-zinc-600">
            Live database aggregations across customers, vendors, KYC submissions, and equipment
            catalogues.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-zinc-600">
            From{' '}
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="ml-1 h-9 rounded-xl border border-border-subtle bg-surface-card px-2.5 text-xs"
            />
          </label>
          <label className="text-xs font-medium text-zinc-600">
            To{' '}
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="ml-1 h-9 rounded-xl border border-border-subtle bg-surface-card px-2.5 text-xs"
            />
          </label>
        </div>
      </div>

      {/* Primary KPI Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-zinc-500">
            <span>Customers</span>
            <Users className="h-4 w-4 text-brand-secondary" />
          </div>
          <p className="text-2xl font-bold text-brand-ink">{metrics.totalCustomers}</p>
          <p className="text-xs text-zinc-600">
            {metrics.activeCustomers} active • {metrics.suspendedCustomers} suspended
          </p>
        </Card>

        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-zinc-500">
            <span>Approved Vendors</span>
            <BadgeCheck className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-bold text-brand-ink">{metrics.approvedVendors}</p>
          <p className="text-xs text-zinc-600">
            {metrics.totalVendors} total • {metrics.rejectedOrSuspendedVendors} rejected/suspended
          </p>
        </Card>

        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-zinc-500">
            <span>Pending Approvals &amp; KYC</span>
            <ShieldAlert className="h-4 w-4 text-brand-primary" />
          </div>
          <p className="text-2xl font-bold text-brand-ink">{metrics.pendingApprovalVendors}</p>
          <p className="text-xs text-zinc-600">
            {metrics.pendingKycSubmissions} KYC queue • {metrics.verifiedKycCount} KYC verified
          </p>
        </Card>

        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-zinc-500">
            <span>Catalogue Footprint</span>
            <Package className="h-4 w-4 text-brand-accent" />
          </div>
          <p className="text-2xl font-bold text-brand-ink">{metrics.totalActiveEquipment}</p>
          <p className="text-xs text-zinc-600">
            Active SKUs • {metrics.totalActivePackages} active packages
          </p>
        </Card>
      </div>

      {/* Registration Trends Visualization + Readiness Card */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border-subtle pb-3">
            <div>
              <h3 className="font-semibold text-brand-ink">
                Customer &amp; Vendor Registration Trends
              </h3>
              <p className="text-xs text-zinc-500">
                Daily signups (Asia/Kolkata) between {analyticsQuery.data.range.startDate} and{' '}
                {analyticsQuery.data.range.endDate}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-zinc-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-brand-secondary" /> Customers
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" /> Vendors
              </span>
            </div>
          </div>

          {registrationTrends.length === 0 ? (
            <EmptyState
              icon={<Activity className="h-6 w-6" />}
              title="No registrations in selected window"
              description="Try expanding the date range filter to view daily signup activity."
            />
          ) : (
            <div className="mt-4 space-y-2.5">
              {registrationTrends.slice(-14).map((row) => (
                <div key={row.date} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <span className="col-span-3 font-mono text-zinc-600">{row.date}</span>
                  <div className="col-span-7 space-y-1">
                    <div className="flex items-center gap-2">
                      <div
                        className="h-2.5 rounded bg-brand-secondary transition-all"
                        style={{
                          width: `${Math.max(4, Math.round((row.customers / maxTrendValue) * 100))}%`,
                        }}
                      />
                      <span className="font-mono text-[11px] text-zinc-600">{row.customers}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-2.5 rounded bg-brand-primary transition-all"
                        style={{
                          width: `${Math.max(4, Math.round((row.vendors / maxTrendValue) * 100))}%`,
                        }}
                      />
                      <span className="font-mono text-[11px] text-zinc-600">{row.vendors}</span>
                    </div>
                  </div>
                  <span className="col-span-2 text-right font-mono text-zinc-500">
                    {row.customers + row.vendors} total
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <h3 className="font-semibold text-brand-ink">Governance Actions &amp; Readiness</h3>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-surface-canvas p-2.5">
              <span className="text-zinc-600">Platform Default Commission</span>
              <span className="font-mono font-semibold text-brand-ink">
                {defaultCommissionBps} bps ({formatBpsToPercent(defaultCommissionBps)})
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-canvas p-2.5">
              <span className="text-zinc-600">MongoDB Topology</span>
              <span className="font-semibold capitalize text-brand-secondary">
                {readinessQuery.data?.database.topology.replace('_', ' ') ?? 'checking...'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-surface-canvas p-2.5">
              <span className="text-zinc-600">Cloudinary Private KYC</span>
              <Badge
                tone={
                  readinessQuery.data?.integrationsConfigured.cloudinary ? 'success' : 'warning'
                }
              >
                {readinessQuery.data?.integrationsConfigured.cloudinary
                  ? 'Configured'
                  : 'Fail-Closed (Unset)'}
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <Link
              to="/admin/vendors/approvals"
              className="flex items-center gap-2 rounded-xl border border-border-subtle p-2.5 font-medium text-brand-ink hover:bg-zinc-50"
            >
              <ShieldCheck className="h-4 w-4 text-brand-primary" />
              Approvals Queue
            </Link>
            <Link
              to="/admin/kyc"
              className="flex items-center gap-2 rounded-xl border border-border-subtle p-2.5 font-medium text-brand-ink hover:bg-zinc-50"
            >
              <Store className="h-4 w-4 text-brand-secondary" />
              KYC Review
            </Link>
            <Link
              to="/admin/categories"
              className="flex items-center gap-2 rounded-xl border border-border-subtle p-2.5 font-medium text-brand-ink hover:bg-zinc-50"
            >
              <FolderKanban className="h-4 w-4 text-brand-accent" />
              Categories
            </Link>
            <Link
              to="/admin/config"
              className="flex items-center gap-2 rounded-xl border border-border-subtle p-2.5 font-medium text-brand-ink hover:bg-zinc-50"
            >
              <Clock className="h-4 w-4 text-zinc-700" />
              Policies &amp; Config
            </Link>
          </div>
        </Card>
      </div>

      {/* Explicit Future-Phase Financial & Booking Sections (No Invented Metrics) */}
      <Card className="border-dashed border-amber-300 bg-amber-50/50">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <Badge tone="warning">Future Phases (Unimplemented Financial Modules)</Badge>
            <h3 className="mt-1.5 text-sm font-semibold text-brand-ink">
              Bookings, GMV, Razorpay Captures &amp; Settlements
            </h3>
            <p className="mt-0.5 text-xs text-zinc-600">
              Revenue, booking volume, commission captures, and settlement totals remain hidden
              until Phase 6 (Booking Engine) and Phase 7 (Payments &amp; Ledger) activate.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Link to="/admin/bookings" className="font-semibold text-brand-primary hover:underline">
              Bookings (P6) →
            </Link>
            <Link to="/admin/payments" className="font-semibold text-brand-primary hover:underline">
              Payments (P7) →
            </Link>
            <Link
              to="/admin/settlements"
              className="font-semibold text-brand-primary hover:underline"
            >
              Settlements (P7) →
            </Link>
          </div>
        </div>
      </Card>

      {/* Recent Administrative & System Audit Trail */}
      <Card>
        <div className="flex items-center justify-between border-b border-border-subtle pb-3">
          <div>
            <h3 className="font-semibold text-brand-ink">
              Recent Administrative &amp; Security Actions
            </h3>
            <p className="text-xs text-zinc-500">
              Latest 10 redacted audit entries (read-only immutable trail)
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
