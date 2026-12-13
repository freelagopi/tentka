import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  Package,
  Plus,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ComingSoonBanner } from '@/components/ui/ComingSoonBanner';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { fetchVendorDashboard } from './vendorApi';

export function VendorDashboardPage() {
  const dashboardQuery = useQuery({
    queryKey: ['vendor-dashboard'],
    queryFn: fetchVendorDashboard,
  });

  if (dashboardQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      </div>
    );
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <ErrorState
        title="Unable to load Vendor Dashboard"
        message="Could not fetch your store statistics from TentKart servers."
        onRetry={() => void dashboardQuery.refetch()}
      />
    );
  }

  const { vendor, counts, kycStatus, inventoryWarnings, recentCatalogueChanges } =
    dashboardQuery.data;

  const approvalTone =
    vendor.approvalStatus === 'APPROVED'
      ? 'success'
      : vendor.approvalStatus === 'REJECTED' || vendor.approvalStatus === 'SUSPENDED'
        ? 'danger'
        : 'warning';

  return (
    <div className="space-y-6 pb-8">
      {/* Store Header + Quick Actions */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border-subtle bg-surface-card p-5 shadow-2xs sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-extrabold text-brand-ink">{vendor.businessName}</h2>
            <Badge tone={approvalTone}>{vendor.approvalStatus}</Badge>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Timezone: <strong>{vendor.timezone}</strong> • Coverage: {vendor.serviceRadiusKm} km •
            Advance: {vendor.advancePaymentPercent}%
          </p>
          {vendor.approvalStatus === 'REJECTED' && vendor.rejectionReason && (
            <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-800">
              Rejection reason: {vendor.rejectionReason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to="/vendor/equipment">
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Add Equipment
            </Button>
          </Link>
          <Link to="/vendor/packages">
            <Button variant="outline" size="sm">
              <Package className="h-4 w-4" />
              Create Package
            </Button>
          </Link>
          <Link to="/vendor/bookings">
            <Button variant="outline" size="sm">
              <ClipboardList className="h-4 w-4" />
              Bookings
            </Button>
          </Link>
          <Link to="/vendor/quotations">
            <Button variant="ghost" size="sm">
              <FileSpreadsheet className="h-4 w-4" />
              Quotes
            </Button>
          </Link>
          <Link to="/vendor/kyc">
            <Button variant="ghost" size="sm">
              KYC Status
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Real Database Metrics Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Equipment Catalogue
            </span>
            <Store className="h-4 w-4 text-brand-primary" />
          </div>
          <p className="font-mono text-2xl font-extrabold text-brand-ink">
            {counts.totalActiveEquipment}
          </p>
          <p className="text-xs text-zinc-500">
            {counts.availableEquipmentCount} available • {counts.unavailableEquipmentCount} paused •{' '}
            {counts.archivedEquipmentCount} archived
          </p>
        </Card>

        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-semibold uppercase tracking-wide">Event Packages</span>
            <Package className="h-4 w-4 text-brand-secondary" />
          </div>
          <p className="font-mono text-2xl font-extrabold text-brand-ink">{counts.totalPackages}</p>
          <p className="text-xs text-zinc-500">
            {counts.activePackagesCount} active packages published
          </p>
        </Card>

        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-semibold uppercase tracking-wide">KYC Verification</span>
            <ShieldCheck className="h-4 w-4 text-brand-secondary" />
          </div>
          <p className="text-lg font-bold text-brand-ink">{kycStatus.approvalStatus}</p>
          <p className="text-xs text-zinc-500">
            {kycStatus.detailsSubmitted ? 'Registration saved' : 'Details pending'} •{' '}
            {kycStatus.documentCount} private doc(s)
          </p>
        </Card>

        <Card className="space-y-1.5">
          <div className="flex items-center justify-between text-zinc-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              14-Day Stock Alerts
            </span>
            <CalendarClock className="h-4 w-4 text-brand-accent" />
          </div>
          <p className="font-mono text-2xl font-extrabold text-brand-ink">
            {inventoryWarnings.length}
          </p>
          <p className="text-xs text-zinc-500">
            <Link to="/vendor/calendar" className="font-medium text-brand-primary hover:underline">
              Inspect Inventory Calendar →
            </Link>
          </p>
        </Card>
      </div>

      {/* Explicit Phase 7/8 Coming Soon Disclaimer (No Fabricated Revenue/Earnings) */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ComingSoonBanner
          phaseLabel="Phase 7"
          title="Settlements, Commissions & Payout Ledger"
          description="Live net earnings, Razorpay capture splits, and automated payout settlements activate in Phase 7. TentKart never displays fabricated revenue figures."
        />
        <ComingSoonBanner
          phaseLabel="Phase 8"
          title="Customer Ratings & Post-Event Reviews"
          description="Verified post-event customer ratings, moderation replies, and rating analytics will activate in Phase 8."
        />
      </div>

      {/* Inventory Warnings & Recent Catalogue Changes */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-brand-ink">Inventory Warnings</h3>
            <Link
              to="/vendor/calendar"
              className="text-xs font-semibold text-brand-primary hover:underline"
            >
              Open Calendar →
            </Link>
          </div>

          {inventoryWarnings.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
              <span>All equipment items have healthy stock across the upcoming 14-day window.</span>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {inventoryWarnings.map((w) => (
                <li
                  key={w.equipmentId}
                  className={`flex items-start gap-3 rounded-xl border p-3 text-xs ${
                    w.severity === 'critical'
                      ? 'border-red-200 bg-red-50 text-red-950'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">{w.equipmentName}</p>
                    <p className="mt-0.5 opacity-90">{w.message}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="space-y-4">
          <h3 className="text-base font-bold text-brand-ink">
            Recent Catalogue &amp; Profile Activity
          </h3>
          {recentCatalogueChanges.length === 0 ? (
            <EmptyState
              title="No catalogue updates recorded yet"
              description="Add equipment or configure your store profile to see activity here."
            />
          ) : (
            <ul className="divide-y divide-border-subtle">
              {recentCatalogueChanges.map((item, idx) => (
                <li
                  key={`${item.entityId}-${idx}`}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-brand-ink">
                      {item.label || item.action.replace(/_/g, ' ')}
                    </p>
                    <p className="text-zinc-500">
                      {item.entityType} • {item.action}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-zinc-400">
                    {new Date(item.createdAt).toLocaleDateString('en-IN')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
