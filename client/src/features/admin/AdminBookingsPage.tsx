import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, Eye, Search } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { Skeleton } from '@/components/ui/Skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  BookingRecord,
  fetchAdminBookings,
  getBookingStatusTone,
} from '@/features/bookings/bookingApi';
import { formatPaiseToINR } from '@/lib/format';

export function AdminBookingsPage() {
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [inventoryFilter, setInventoryFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(null);
  const debouncedSearch = useDebouncedValue(searchInput.trim(), 300);

  const query = useQuery({
    queryKey: ['admin-bookings', debouncedSearch || q, statusFilter, inventoryFilter, page],
    queryFn: () =>
      fetchAdminBookings({
        q: debouncedSearch || q || undefined,
        status: statusFilter,
        inventoryState: inventoryFilter,
        page,
        limit: 15,
      }),
  });

  const summary = query.data?.statusSummary || {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-brand-ink">
          Platform Booking Oversight
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Read-only Super Admin monitor tracking booking lifecycles, inventory allocation states,
          SLA expirations, and frozen snapshots.
        </p>
      </div>

      {/* Live Status Counters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          'PENDING_PAYMENT',
          'AWAITING_VENDOR_APPROVAL',
          'CONFIRMED',
          'CANCELLED',
          'AUTO_REJECTED',
          'EXPIRED',
        ].map((st) => (
          <Card key={st} className="p-3.5">
            <p className="truncate text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {st.replace(/_/g, ' ')}
            </p>
            <p className="mt-1 font-mono text-xl font-extrabold text-brand-ink">
              {summary[st] ?? 0}
            </p>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQ(searchInput);
            setPage(1);
          }}
          className="flex flex-1 min-w-52 items-center gap-2 rounded-xl border border-border-subtle bg-surface-canvas px-3 py-1.5"
        >
          <Search className="h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search booking number or event type..."
            className="w-full bg-transparent text-xs focus:outline-none"
          />
        </form>

        <select
          aria-label="Filter booking status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-xs"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
          <option value="AWAITING_VENDOR_APPROVAL">AWAITING_VENDOR_APPROVAL</option>
          <option value="CONFIRMED">CONFIRMED</option>
          <option value="CANCELLED">CANCELLED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="AUTO_REJECTED">AUTO_REJECTED</option>
          <option value="EXPIRED">EXPIRED</option>
        </select>

        <select
          aria-label="Filter inventory state"
          value={inventoryFilter}
          onChange={(e) => {
            setInventoryFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-xl border border-border-subtle bg-surface-canvas px-3 text-xs"
        >
          <option value="ALL">All Inventory States</option>
          <option value="ALLOCATED">ALLOCATED</option>
          <option value="RELEASED">RELEASED</option>
          <option value="NONE">NONE</option>
        </select>
      </Card>

      {query.isLoading ? (
        <Skeleton className="h-56 w-full rounded-2xl" />
      ) : query.isError ? (
        <ErrorState title="Could not load platform bookings" onRetry={() => void query.refetch()} />
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="No matching bookings found"
          description="No bookings match the current search, booking status, or inventory filter criteria."
        />
      ) : (
        <div className="space-y-4">
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-subtle bg-zinc-50 text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Booking Ref</th>
                  <th className="px-4 py-3 font-semibold">Customer &amp; Vendor</th>
                  <th className="px-4 py-3 font-semibold">Dates</th>
                  <th className="px-4 py-3 font-semibold">Status &amp; Stock</th>
                  <th className="px-4 py-3 font-semibold text-right">Grand Total</th>
                  <th className="px-4 py-3 font-semibold text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {query.data.items.map((b) => {
                  const cust =
                    typeof b.customerId === 'object' && b.customerId ? b.customerId : null;
                  const vend = typeof b.vendorId === 'object' && b.vendorId ? b.vendorId : null;

                  return (
                    <tr key={b._id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-brand-ink">
                        {b.bookingNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-brand-ink">
                          {cust?.fullName || 'Customer'}
                        </p>
                        <p className="text-zinc-500">Vendor: {vend?.businessName || 'Vendor'}</p>
                      </td>
                      <td className="px-4 py-3 text-zinc-600">
                        {b.eventDetails.eventStartDate} → {b.eventDetails.eventEndDate}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone={getBookingStatusTone(b.status)}>{b.status}</Badge>
                          <Badge tone={b.inventoryState === 'ALLOCATED' ? 'teal' : 'neutral'}>
                            {b.inventoryState}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums-money font-bold text-brand-ink">
                        {formatPaiseToINR(b.priceSnapshot.grandTotalPaise)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Inspect ${b.bookingNumber}`}
                          onClick={() => setSelectedBooking(b)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <PaginationBar
            page={query.data.meta.page}
            totalPages={query.data.meta.totalPages}
            totalItems={query.data.meta.total}
            onPageChange={setPage}
          />
        </div>
      )}

      <Modal
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title={`Booking Oversight — ${selectedBooking?.bookingNumber || ''}`}
        description={`Inventory: ${selectedBooking?.inventoryState || ''} • Payment: ${selectedBooking?.paymentStatus || ''}`}
        maxWidthClass="max-w-2xl"
      >
        {selectedBooking && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-xl bg-zinc-50 p-3 sm:grid-cols-2">
              <div>
                <p className="text-zinc-500">Commission Snapshot</p>
                <p className="font-mono font-bold">
                  {formatPaiseToINR(selectedBooking.priceSnapshot.platformCommissionPaise)} (
                  {selectedBooking.priceSnapshot.platformCommissionBps} bps)
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Refundable Deposit (Separate)</p>
                <p className="font-mono font-bold">
                  {formatPaiseToINR(selectedBooking.priceSnapshot.securityDepositPaise)}
                </p>
              </div>
            </div>
            <div>
              <h4 className="mb-1.5 font-bold uppercase text-zinc-500">Audit Timeline</h4>
              <ul className="space-y-1">
                {selectedBooking.statusHistory.map((h, i) => (
                  <li key={i} className="flex justify-between text-zinc-700">
                    <span>
                      <strong>{h.status}</strong> ({h.changedByRole}) — {h.reason}
                    </span>
                    <span className="font-mono text-zinc-400">
                      {new Date(h.timestamp).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
