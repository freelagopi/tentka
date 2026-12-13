import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Search, UserCheck, UserX, Users } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { extractApiErrorMessage } from '@/lib/axios';
import { useToastStore } from '@/stores/useToastStore';
import {
  AdminCustomerSummary,
  fetchAdminCustomerDetail,
  fetchAdminCustomers,
  updateAdminCustomerStatus,
} from './adminApi';

export function AdminCustomersPage() {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [page, setPage] = useState(1);

  const [inspectCustomerId, setInspectCustomerId] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<AdminCustomerSummary | null>(null);
  const [reason, setReason] = useState('');
  const debouncedQ = useDebouncedValue(q.trim(), 300);

  const listQuery = useQuery({
    queryKey: ['admin-customers', debouncedQ, statusFilter, sort, page],
    queryFn: () =>
      fetchAdminCustomers({
        q: debouncedQ || undefined,
        status: statusFilter,
        sort,
        page,
        limit: 12,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['admin-customer-detail', inspectCustomerId],
    queryFn: () => fetchAdminCustomerDetail(inspectCustomerId!),
    enabled: Boolean(inspectCustomerId),
  });

  const statusMutation = useMutation({
    mutationFn: async () => {
      if (!toggleTarget) return;
      return updateAdminCustomerStatus(toggleTarget._id, {
        isActive: !toggleTarget.isActive,
        reason: reason.trim(),
      });
    },
    onSuccess: (updated) => {
      pushToast({
        variant: 'success',
        title: `Customer ${updated?.isActive ? 'reactivated' : 'suspended'}`,
      });
      setToggleTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-customers'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-analytics'] });
      if (inspectCustomerId) {
        void queryClient.invalidateQueries({
          queryKey: ['admin-customer-detail', inspectCustomerId],
        });
      }
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Failed to update customer status',
        description: extractApiErrorMessage(err),
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-brand-ink">Customer Governance</h2>
        <p className="text-sm text-zinc-600">
          Inspect safe customer accounts, review security audit events, and suspend or reactivate
          access with immediate session revocation.
        </p>
      </div>

      <Card className="grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, email, or phone…"
            aria-label="Search customers"
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface-canvas pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter customer status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'SUSPENDED');
            setPage(1);
          }}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Accounts</option>
          <option value="SUSPENDED">Suspended Accounts</option>
        </select>
        <select
          aria-label="Sort customers"
          value={sort}
          onChange={(e) => setSort(e.target.value as 'newest' | 'oldest' | 'name')}
          className="h-10 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-sm"
        >
          <option value="newest">Newest Registered</option>
          <option value="oldest">Oldest First</option>
          <option value="name">Name (A–Z)</option>
        </select>
      </Card>

      {listQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : listQuery.isError ? (
        <ErrorState title="Could not load customers" onRetry={() => void listQuery.refetch()} />
      ) : listQuery.data && listQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No customer accounts found"
          description="Try clearing search filters."
        />
      ) : listQuery.data ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface-card">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-canvas text-xs uppercase text-zinc-500">
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Registered</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {listQuery.data.items.map((c) => (
                  <tr key={c._id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-brand-ink">{c.fullName}</p>
                      <p className="text-xs text-zinc-500">
                        {c.savedAddressCount} saved address(es)
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-700">
                      <p>{c.email}</p>
                      <p>{c.phone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={c.isActive ? 'success' : 'danger'}>
                        {c.isActive ? 'ACTIVE' : 'SUSPENDED'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600">
                      {new Date(c.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setInspectCustomerId(c._id)}
                        >
                          <Eye className="h-3.5 w-3.5" /> Details
                        </Button>
                        <Button
                          size="sm"
                          variant={c.isActive ? 'danger' : 'secondary'}
                          onClick={() => setToggleTarget(c)}
                        >
                          {c.isActive ? (
                            <>
                              <UserX className="h-3.5 w-3.5" /> Suspend
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" /> Reactivate
                            </>
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-600">
            <span>
              Page {listQuery.data.meta.page} of {listQuery.data.meta.totalPages} (
              {listQuery.data.meta.total} total)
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
                disabled={page >= listQuery.data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Safe Customer Details & Audit Modal */}
      <Modal
        open={Boolean(inspectCustomerId)}
        onClose={() => setInspectCustomerId(null)}
        title="Customer Account Profile & Audit Trail"
      >
        {detailQuery.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : detailQuery.data ? (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-surface-canvas p-3 space-y-1">
              <p className="text-sm font-bold text-brand-ink">
                {detailQuery.data.customer.fullName}
              </p>
              <p className="font-mono text-zinc-600">
                {detailQuery.data.customer.email} • {detailQuery.data.customer.phone}
              </p>
              <p className="text-zinc-500">
                Saved cities:{' '}
                {detailQuery.data.customer.addresses.length > 0
                  ? detailQuery.data.customer.addresses
                      .map((a) => `${a.label} (${a.city})`)
                      .join(', ')
                  : 'None'}
              </p>
            </div>

            <div>
              <h4 className="mb-2 font-semibold text-brand-ink">Recent Account Audit Events</h4>
              {detailQuery.data.auditLogs.length === 0 ? (
                <p className="text-zinc-500">No recorded audit events.</p>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto">
                  {detailQuery.data.auditLogs.map((log) => (
                    <div key={log._id} className="rounded-lg border border-border-subtle p-2">
                      <div className="flex justify-between font-medium text-brand-ink">
                        <span>{log.action}</span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Suspend / Reactivate Confirmation Modal */}
      <Modal
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        title={
          toggleTarget?.isActive
            ? `Suspend Customer: ${toggleTarget.fullName}?`
            : `Reactivate Customer: ${toggleTarget?.fullName ?? ''}?`
        }
        description={
          toggleTarget?.isActive
            ? 'Immediately invalidates active refresh sessions and blocks protected API access.'
            : 'Restores customer login and booking eligibility.'
        }
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mandatory audit reason (min 5 characters)..."
            className="w-full rounded-xl border border-border-subtle p-2.5 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setToggleTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={toggleTarget?.isActive ? 'danger' : 'secondary'}
              isLoading={statusMutation.isPending}
              onClick={() => statusMutation.mutate()}
            >
              Confirm
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
