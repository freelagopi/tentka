import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { Skeleton } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import {
  BookingRecord,
  BookingStatus,
  decideVendorBookingRequest,
  fetchVendorBookings,
  getBookingStatusTone,
  updateVendorBookingFulfillmentStatus,
} from '@/features/bookings/bookingApi';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';

const NEXT_FULFILLMENT_STEP: Partial<Record<BookingStatus, BookingStatus>> = {
  CONFIRMED: 'PREPARING',
  PREPARING: 'DISPATCHED',
  DISPATCHED: 'SETUP_COMPLETED',
  SETUP_COMPLETED: 'EVENT_ACTIVE',
  EVENT_ACTIVE: 'PICKUP_SCHEDULED',
  PICKUP_SCHEDULED: 'COMPLETED',
};

export function VendorBookingsPage() {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(null);
  const [rejectTarget, setRejectTarget] = useState<BookingRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const pushToast = useToastStore((s) => s.pushToast);

  const bookingsQuery = useQuery({
    queryKey: ['vendor-bookings', statusFilter, page],
    queryFn: () => fetchVendorBookings({ status: statusFilter, page, limit: 12 }),
  });

  const decisionMutation = useMutation({
    mutationFn: ({
      bookingId,
      decision,
      reason,
    }: {
      bookingId: string;
      decision: 'CONFIRMED' | 'REJECTED';
      reason?: string;
    }) => decideVendorBookingRequest(bookingId, { decision, reason }),
    onSuccess: (updated) => {
      setRejectTarget(null);
      setRejectReason('');
      pushToast({
        variant: 'success',
        title: `Booking ${updated.bookingNumber} ${updated.status.toLowerCase()}`,
      });
      void bookingsQuery.refetch();
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Booking decision failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const fulfillmentMutation = useMutation({
    mutationFn: ({ bookingId, nextStatus }: { bookingId: string; nextStatus: BookingStatus }) =>
      updateVendorBookingFulfillmentStatus(bookingId, { nextStatus }),
    onSuccess: (updated) => {
      pushToast({
        variant: 'success',
        title: `${updated.bookingNumber} updated to ${updated.status}`,
      });
      void bookingsQuery.refetch();
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Fulfillment update failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-brand-ink">
          Vendor Bookings &amp; Fulfillment
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Review incoming rental orders, accept or reject paid requests within SLA, and track setup
          and pickup execution.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          'ALL',
          'PENDING_PAYMENT',
          'AWAITING_VENDOR_APPROVAL',
          'CONFIRMED',
          'DISPATCHED',
          'COMPLETED',
          'REJECTED',
          'AUTO_REJECTED',
          'EXPIRED',
        ].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => {
              setStatusFilter(st);
              setPage(1);
            }}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold ${
              statusFilter === st
                ? 'border-brand-primary bg-brand-primary-soft text-brand-primary'
                : 'border-border-subtle bg-surface-card text-zinc-600 hover:bg-zinc-50'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {bookingsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : bookingsQuery.isError ? (
        <ErrorState
          title="Could not load vendor bookings"
          onRetry={() => void bookingsQuery.refetch()}
        />
      ) : !bookingsQuery.data || bookingsQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="No vendor bookings found"
          description="Incoming customer reservations and converted quotations for your shop will appear here."
        />
      ) : (
        <div className="space-y-4">
          {bookingsQuery.data.items.map((booking) => {
            const customerObj =
              typeof booking.customerId === 'object' && booking.customerId
                ? booking.customerId
                : null;
            const nextStep = NEXT_FULFILLMENT_STEP[booking.status];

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
                      <User className="h-4 w-4 text-brand-primary" />
                      {customerObj?.fullName || 'Customer'} ({booking.eventDetails.contactPhone})
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <Calendar className="h-3.5 w-3.5" />
                      {booking.eventDetails.eventStartDate} → {booking.eventDetails.eventEndDate} •{' '}
                      {booking.eventDetails.eventType}
                    </p>
                    {booking.status === 'PENDING_PAYMENT' && (
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-amber-700">
                        <Clock className="h-3.5 w-3.5" />
                        <span>
                          Unpaid hold allocation — payment capture unlocks vendor approval
                        </span>
                        <Badge tone="warning">Coming Soon • Phase 7</Badge>
                      </p>
                    )}
                    {booking.status === 'AWAITING_VENDOR_APPROVAL' &&
                      booking.vendorApprovalDeadlineAt && (
                        <p className="flex items-center gap-1 text-xs font-semibold text-amber-800">
                          <Clock className="h-3.5 w-3.5" />
                          Respond before{' '}
                          {new Date(booking.vendorApprovalDeadlineAt).toLocaleString()} (SLA
                          auto-reject applies)
                        </p>
                      )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <p className="tabular-nums-money text-lg font-extrabold text-brand-ink">
                        {formatPaiseToINR(booking.priceSnapshot.grandTotalPaise)}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Est. Net Earning{' '}
                        {formatPaiseToINR(booking.priceSnapshot.vendorNetEarningPaise)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedBooking(booking)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </Button>

                      {booking.status === 'AWAITING_VENDOR_APPROVAL' && (
                        <>
                          <Button
                            size="sm"
                            isLoading={decisionMutation.isPending}
                            onClick={() =>
                              decisionMutation.mutate({
                                bookingId: booking._id,
                                decision: 'CONFIRMED',
                              })
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setRejectTarget(booking)}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        </>
                      )}

                      {nextStep && (
                        <Button
                          size="sm"
                          variant="secondary"
                          isLoading={fulfillmentMutation.isPending}
                          onClick={() =>
                            fulfillmentMutation.mutate({
                              bookingId: booking._id,
                              nextStatus: nextStep,
                            })
                          }
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Mark {nextStep}
                        </Button>
                      )}
                    </div>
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

      {/* Detail Modal */}
      <Modal
        open={Boolean(selectedBooking)}
        onClose={() => setSelectedBooking(null)}
        title={`Booking ${selectedBooking?.bookingNumber || ''}`}
        description={selectedBooking?.eventDetails.venueAddress}
        maxWidthClass="max-w-2xl"
      >
        {selectedBooking && (
          <div className="space-y-4 text-sm">
            <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle px-4">
              {selectedBooking.lineItems.map((li, i) => (
                <div key={i} className="flex justify-between py-2">
                  <span>
                    {li.nameSnapshot} × {li.quantity}
                  </span>
                  <span className="tabular-nums-money font-semibold">
                    {formatPaiseToINR(li.lineRentalPaise)}
                  </span>
                </div>
              ))}
            </div>
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                Status Timeline
              </h3>
              <ul className="space-y-1.5 text-xs">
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

      {/* Reject Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => {
          setRejectTarget(null);
          setRejectReason('');
        }}
        title="Reject Booking Request"
        description={`Booking ${rejectTarget?.bookingNumber || ''}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-zinc-600">
            Rejecting releases all reserved inventory dates back to available stock immediately.
          </p>
          <Textarea
            label="Rejection Reason"
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Reason (minimum 5 characters)..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={rejectReason.trim().length < 5 || !rejectTarget}
              isLoading={decisionMutation.isPending}
              onClick={() =>
                rejectTarget &&
                decisionMutation.mutate({
                  bookingId: rejectTarget._id,
                  decision: 'REJECTED',
                  reason: rejectReason,
                })
              }
            >
              Confirm Rejection
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
