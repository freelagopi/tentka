import { useQuery } from '@tanstack/react-query';
import { Calendar, ChevronRight, ClipboardList, Store } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { Skeleton } from '@/components/ui/Skeleton';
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
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const bookingsQuery = useQuery({
    queryKey: ['customer-bookings', statusFilter, page],
    queryFn: () => fetchMyBookings({ status: statusFilter, page, limit: 10 }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-brand-ink">My Event Bookings</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Track live inventory allocations, immutable quote snapshots, and vendor decisions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Booking status filters">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={statusFilter === tab.value}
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
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : bookingsQuery.isError ? (
        <ErrorState
          title="Failed to load your bookings"
          message="Could not retrieve booking records from TentKart servers."
          onRetry={() => void bookingsQuery.refetch()}
        />
      ) : !bookingsQuery.data || bookingsQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="No bookings found"
          description="Start by exploring local tent house vendors and adding items to your cart."
          actionLabel="Find Vendors"
          onAction={() => navigate('/search')}
        />
      ) : (
        <div className="space-y-4">
          {bookingsQuery.data.items.map((booking) => {
            const vendorObj =
              typeof booking.vendorId === 'object' && booking.vendorId ? booking.vendorId : null;
            return (
              <Card
                key={booking._id}
                className="p-5 transition-colors hover:border-brand-primary/40"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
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
                      {booking.eventDetails.rentalDays} days) • {booking.eventDetails.eventType} •{' '}
                      {booking.lineItems.length} line item(s)
                    </p>
                  </div>

                  <div className="flex flex-row items-center justify-between gap-3 border-t border-border-subtle pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                    <div className="sm:text-right">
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

          <PaginationBar
            page={bookingsQuery.data.meta.page}
            totalPages={bookingsQuery.data.meta.totalPages}
            totalItems={bookingsQuery.data.meta.total}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
