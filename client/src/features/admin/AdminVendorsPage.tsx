import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Search, ShieldCheck, Store } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { fetchAdminVendors, KycVerificationStatus, VendorApprovalStatus } from './adminApi';
import { formatBpsToPercent } from './adminSchemas';

const APPROVAL_BADGE: Record<VendorApprovalStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  APPROVED: 'success',
  PENDING_APPROVAL: 'warning',
  REJECTED: 'danger',
  SUSPENDED: 'danger',
};

const KYC_BADGE: Record<KycVerificationStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  VERIFIED: 'success',
  SUBMITTED: 'warning',
  REJECTED: 'danger',
  NOT_SUBMITTED: 'neutral',
};

export function AdminVendorsPage({
  defaultFilter = 'ALL',
}: {
  defaultFilter?: 'ALL' | 'PENDING_APPROVAL';
}) {
  const [q, setQ] = useState('');
  const [approvalStatus, setApprovalStatus] = useState<string>(defaultFilter);
  const [kycStatus, setKycStatus] = useState<string>('ALL');
  const [sort, setSort] = useState<string>('newest');
  const [page, setPage] = useState(1);

  const vendorsQuery = useQuery({
    queryKey: ['admin-vendors', q, approvalStatus, kycStatus, sort, page],
    queryFn: () =>
      fetchAdminVendors({
        q: q.trim() || undefined,
        approvalStatus,
        kycStatus,
        sort,
        page,
        limit: 12,
      }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-brand-ink">
            {defaultFilter === 'PENDING_APPROVAL'
              ? 'Vendor Approval Queue'
              : 'All Marketplace Vendors'}
          </h2>
          <p className="text-sm text-zinc-600">
            Search, audit eligibility, approve, reject, suspend, or set commission overrides.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/kyc">
            <Button variant="outline" size="sm">
              <ShieldCheck className="h-4 w-4" />
              KYC Review Queue
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters Toolbar */}
      <Card className="grid gap-3 md:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search business, owner, city…"
            aria-label="Search vendors"
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface-canvas pl-9 pr-3 text-sm"
          />
        </div>

        <select
          aria-label="Filter by approval status"
          value={approvalStatus}
          onChange={(e) => {
            setApprovalStatus(e.target.value);
            setPage(1);
          }}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="ALL">All Approval States</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="SUSPENDED">Suspended</option>
        </select>

        <select
          aria-label="Filter by KYC status"
          value={kycStatus}
          onChange={(e) => {
            setKycStatus(e.target.value);
            setPage(1);
          }}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="ALL">All KYC States</option>
          <option value="SUBMITTED">KYC Submitted</option>
          <option value="VERIFIED">KYC Verified</option>
          <option value="REJECTED">KYC Rejected</option>
          <option value="NOT_SUBMITTED">Not Submitted</option>
        </select>

        <select
          aria-label="Sort vendors"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="newest">Newest Registered</option>
          <option value="oldest">Oldest First</option>
          <option value="name">Business Name (A–Z)</option>
          <option value="updated">Recently Updated</option>
        </select>
      </Card>

      {/* Directory List */}
      {vendorsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : vendorsQuery.isError ? (
        <ErrorState
          title="Failed to load vendor directory"
          onRetry={() => void vendorsQuery.refetch()}
        />
      ) : vendorsQuery.data && vendorsQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<Store className="h-6 w-6" />}
          title="No vendors match filters"
          description="Try resetting status or search filters to view other registered vendors."
        />
      ) : vendorsQuery.data ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface-card">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-canvas text-xs uppercase text-zinc-500">
                  <th className="px-4 py-3 font-semibold">Vendor &amp; Owner</th>
                  <th className="px-4 py-3 font-semibold">City &amp; Radius</th>
                  <th className="px-4 py-3 font-semibold">Approval</th>
                  <th className="px-4 py-3 font-semibold">KYC Status</th>
                  <th className="px-4 py-3 font-semibold">Commission</th>
                  <th className="px-4 py-3 font-semibold">Catalogue</th>
                  <th className="px-4 py-3 text-right font-semibold">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {vendorsQuery.data.items.map((v) => (
                  <tr key={v._id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-brand-ink">{v.businessName}</p>
                      <p className="text-xs text-zinc-500">
                        {v.ownerName} • {v.ownerUser?.email ?? '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600">
                      <p>
                        {v.city}, {v.state}
                      </p>
                      <p>{v.serviceRadiusKm} km radius</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={APPROVAL_BADGE[v.approvalStatus]}>
                        {v.approvalStatus.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={KYC_BADGE[v.kycVerificationStatus]}>
                        {v.kycVerificationStatus} ({v.kycDocumentCount} docs)
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-700">
                      {formatBpsToPercent(v.commissionRateBps)}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600">
                      {v.equipmentCount} SKUs • {v.packageCount} pkgs
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/admin/vendors/${v._id}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-border-subtle px-3 py-1.5 text-xs font-semibold text-brand-ink hover:bg-zinc-100"
                      >
                        Inspect <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>
              Page {vendorsQuery.data.meta.page} of {vendorsQuery.data.meta.totalPages} (
              {vendorsQuery.data.meta.total} total)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= vendorsQuery.data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
