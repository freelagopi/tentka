import { useQuery } from '@tanstack/react-query';
import { Calendar, ChevronRight, ClipboardList, Store } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatPaiseToINR } from '@/lib/format';
import { fetchMyBookings, getBookingStatusTone } from './bookingApi';

const STATUS_TABS = [
  { label: 'All Bookings', value: 'ALL' },
  { label: 'Pending Payment', value: 'PENDING_PAYMENT' },
  { label: 'Awaiting Vendor', value: 'AWAITING_VENDOR_APPROVAL' },
  { label: 'Confirmed', value: 'CONFIRMED' },
  { label: 'Cancelled / Expired', value: 'CANCELLED' },
];

export function CustomerBookingsPage() {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const bookingsQuery = useQuery({
    queryKey: ['customer-bookings', statusFilter, page],
    queryFn: () => fetchMyBookings({ status: statusFilter, page, limit: 10 }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-brand-ink">My Event Bookings</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Track live inventory allocations, immutable quote snapshots, and vendor decisions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/quotations">
            <Button variant="outline" size="sm">
              My Quotations
            </Button>
          </Link>
          <Link to="/search">
            <Button size="sm">Browse Marketplace</Button>
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => {
              setStatusFilter(tab.value);
              setPage(1);
            }}
            className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === tab.value
                ? 'border-brand-primary bg-brand-primary-soft text-brand-primary'
                : 'border-border-subtle bg-surface-card text-zinc-600 hover:bg-zinc-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {bookingsQuery.isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((idx) => (
            <Card key={idx} className="h-32 animate-pulse bg-zinc-100" />
          ))}
        </div>
      ) : bookingsQuery.isError ? (
        <Card className="p-6 text-center">
          <p className="text-sm font-semibold text-red-700">Failed to load your bookings.</p>
          <Button className="mt-3" size="sm" onClick={() => bookingsQuery.refetch()}>
            Retry
          </Button>
        </Card>
      ) : !bookingsQuery.data || bookingsQuery.data.items.length === 0 ? (
        <Card className="p-10 text-center">
          <ClipboardList className="mx-auto h-10 w-10 text-zinc-400" />
          <h2 className="mt-3 text-base font-bold text-brand-ink">No bookings found</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Start by exploring local tent house vendors and adding items to your cart.
          </p>
          <Link to="/search" className="mt-5 inline-block">
            <Button size="sm">Find Vendors</Button>
          </Link>
        </Card>
      ) : (
        <div className="space-y-4">
          {bookingsQuery.data.items.map((booking) => {
            const vendorObj =
              typeof booking.vendorId === 'object' && booking.vendorId ? booking.vendorId : null;
            return (
              <Card key={booking._id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-brand-ink">
                        {booking.bookingNumber}
                      </span>
                      <Badge tone={getBookingStatusTone(booking.status)}>{booking.status}</Badge>
                      <Badge tone={booking.inventoryState === 'ALLOCATED' ? 'teal' : 'neutral'}>
                        Stock: {booking.inventoryState}
                      </Badge>
                    </div>

                    <p className="flex items-center gap-1.5 text-sm font-semibold text-zinc-800">
                      <Store className="h-4 w-4 text-brand-primary" />
                      {vendorObj?.businessName || 'TentKart Partner'}
                      {vendorObj?.address?.city ? ` • ${vendorObj.address.city}` : ''}
                    </p>

                    <p className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <Calendar className="h-3.5 w-3.5" />
                      {booking.eventDetails.eventStartDate} to {booking.eventDetails.eventEndDate} (
                      {booking.eventDetails.rentalDays} days) • {booking.eventDetails.eventType}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <p className="tabular-nums-money text-lg font-extrabold text-brand-ink">
                        {formatPaiseToINR(booking.priceSnapshot.grandTotalPaise)}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Includes {formatPaiseToINR(booking.priceSnapshot.securityDepositPaise)}{' '}
                        refundable deposit
                      </p>
                    </div>
                    <Link to={`/bookings/${booking._id}`}>
                      <Button size="sm" variant="outline">
                        Manage &amp; Timeline
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}

          {bookingsQuery.data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-xs text-zinc-500">
                Page {bookingsQuery.data.meta.page} of {bookingsQuery.data.meta.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= bookingsQuery.data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
