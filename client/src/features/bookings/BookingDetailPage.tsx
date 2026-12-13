import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatDistanceMeters, formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';
import { cancelMyBooking, fetchBookingDetail, getBookingStatusTone } from './bookingApi';

export function BookingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const pushToast = useToastStore((s) => s.pushToast);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const detailQuery = useQuery({
    queryKey: ['booking-detail', id],
    enabled: Boolean(id),
    queryFn: () => fetchBookingDetail(id!),
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelMyBooking(id!, cancelReason),
    onSuccess: () => {
      setCancelOpen(false);
      setCancelReason('');
      pushToast({
        variant: 'success',
        title: 'Booking cancelled cleanly',
        description: 'Allocated inventory has been released back to vendor stock.',
      });
      void detailQuery.refetch();
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Cancellation failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 pb-10">
        <Skeleton className="h-16 w-2/3" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 pb-10">
        <ErrorState
          title="Booking record unavailable"
          message={extractApiErrorMessage(detailQuery.error, 'Booking record could not be loaded.')}
          onRetry={() => void detailQuery.refetch()}
        />
        <div className="text-center">
          <Link to="/bookings">
            <Button size="sm" variant="outline">
              Back to My Bookings
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const booking = detailQuery.data;
  const vendorObj =
    typeof booking.vendorId === 'object' && booking.vendorId ? booking.vendorId : null;
  const canCancel = ['PENDING_PAYMENT', 'AWAITING_VENDOR_APPROVAL', 'CONFIRMED'].includes(
    booking.status,
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/bookings"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to My Bookings
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-extrabold text-brand-ink">
              {booking.bookingNumber}
            </h1>
            <Badge tone={getBookingStatusTone(booking.status)}>{booking.status}</Badge>
            <Badge tone={booking.inventoryState === 'ALLOCATED' ? 'teal' : 'neutral'}>
              Inventory: {booking.inventoryState}
            </Badge>
            <Badge tone="neutral">Payment: {booking.paymentStatus}</Badge>
          </div>
        </div>

        {canCancel && (
          <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
            <ShieldAlert className="h-4 w-4" />
            Cancel Booking
          </Button>
        )}
      </div>

      {booking.status === 'PENDING_PAYMENT' && (
        <Card className="border-amber-300 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-1 text-sm text-amber-950">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold">Awaiting Payment Verification</p>
                <Badge tone="warning">Razorpay Coming Soon • Phase 7</Badge>
              </div>
              <p className="text-xs leading-relaxed text-amber-900">
                Your equipment stock is safely reserved until{' '}
                <strong className="font-mono">
                  {booking.paymentDeadlineAt
                    ? new Date(booking.paymentDeadlineAt).toLocaleString()
                    : 'expiration deadline'}
                </strong>
                . Unpaid bookings expire automatically and release inventory without duplicate
                deduction. Online Razorpay checkout activates in Phase 7.
              </p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Card className="space-y-3 p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
              <Store className="h-4 w-4 text-brand-primary" />
              Event &amp; Vendor Snapshot
            </h2>
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-zinc-500">Vendor</p>
                <p className="font-semibold text-brand-ink">
                  {vendorObj?.businessName || 'TentKart Vendor'}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Event Dates ({booking.vendorTimezone})</p>
                <p className="flex items-center gap-1 font-medium text-brand-ink">
                  <Calendar className="h-3.5 w-3.5 text-brand-secondary" />
                  {booking.eventDetails.eventStartDate} → {booking.eventDetails.eventEndDate} (
                  {booking.eventDetails.rentalDays} days)
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-zinc-500">Venue Address</p>
                <p className="flex items-start gap-1 text-zinc-700">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  {booking.eventDetails.venueAddress}
                </p>
              </div>
              {booking.quotationId && (
                <div className="sm:col-span-2">
                  <Badge tone="teal">
                    <FileText className="h-3 w-3" />
                    Converted from Quotation ID: {booking.quotationId}
                  </Badge>
                </div>
              )}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="mb-3 text-base font-bold text-brand-ink">
              Immutable Booked Items Snapshot
            </h2>
            <div className="divide-y divide-border-subtle">
              {booking.lineItems.map((item, idx) => (
                <div
                  key={`${item.sourceId}-${idx}`}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-brand-ink">{item.nameSnapshot}</p>
                    <p className="text-xs text-zinc-500">
                      {item.itemType} • Qty {item.quantity} @{' '}
                      {formatPaiseToINR(item.unitDailyRatePaise)}/day
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tabular-nums-money font-semibold text-brand-ink">
                      {formatPaiseToINR(item.lineRentalPaise)}
                    </p>
                    {item.securityDepositPaise > 0 && (
                      <p className="text-[11px] text-zinc-500">
                        Deposit {formatPaiseToINR(item.securityDepositPaise)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="mb-4 text-base font-bold text-brand-ink">Booking Status Timeline</h2>
            <ol className="relative space-y-4 border-l-2 border-border-subtle pl-5">
              {booking.statusHistory.map((entry, idx) => {
                const isLatest = idx === booking.statusHistory.length - 1;
                return (
                  <li key={idx} className="relative text-sm">
                    <span
                      className={`absolute -left-[27px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border bg-surface-card ${
                        isLatest
                          ? 'border-brand-primary text-brand-primary'
                          : 'border-brand-secondary text-brand-secondary'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-brand-ink">{entry.status}</span>
                      <Badge tone="neutral">{entry.changedByRole}</Badge>
                      <span className="font-mono text-[11px] text-zinc-400">
                        {new Date(entry.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-600">{entry.reason}</p>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-3 p-6">
            <h2 className="text-base font-bold text-brand-ink">
              Frozen Price &amp; Deposit Snapshot
            </h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-zinc-600">
                <span>Equipment Subtotal</span>
                <span className="tabular-nums-money font-medium text-brand-ink">
                  {formatPaiseToINR(booking.priceSnapshot.equipmentSubtotalPaise)}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>
                  Delivery ({formatDistanceMeters(booking.priceSnapshot.deliveryDistanceMeters)})
                </span>
                <span className="tabular-nums-money font-medium text-brand-ink">
                  {formatPaiseToINR(booking.priceSnapshot.deliveryFeePaise)}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Installation Fee</span>
                <span className="tabular-nums-money font-medium text-brand-ink">
                  {formatPaiseToINR(booking.priceSnapshot.installationFeePaise)}
                </span>
              </div>
              {booking.priceSnapshot.discountPaise > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Negotiated Quote Discount</span>
                  <span className="tabular-nums-money font-medium">
                    -{formatPaiseToINR(booking.priceSnapshot.discountPaise)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-zinc-600">
                <span>
                  Provisional GST ({(booking.priceSnapshot.gstRateBps / 100).toFixed(2)}%)
                </span>
                <span className="tabular-nums-money font-medium text-brand-ink">
                  {formatPaiseToINR(booking.priceSnapshot.gstAmountPaise)}
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-teal-50 px-2.5 py-2 text-teal-900">
                <span>Refundable Security Deposit</span>
                <span className="tabular-nums-money font-bold">
                  {formatPaiseToINR(booking.priceSnapshot.securityDepositPaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-border-subtle pt-3 text-base font-extrabold text-brand-ink">
                <span>Grand Total</span>
                <span className="tabular-nums-money">
                  {formatPaiseToINR(booking.priceSnapshot.grandTotalPaise)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-zinc-500">
                <span>Advance Required ({booking.priceSnapshot.advancePercent}%)</span>
                <span className="tabular-nums-money font-semibold text-brand-primary">
                  {formatPaiseToINR(booking.priceSnapshot.advancePayablePaise)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
              {booking.policySnapshot.taxTreatmentNote}
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-bold text-brand-ink">Cancellation Policy Snapshot</h3>
            <ul className="mt-2 space-y-1 text-xs text-zinc-600">
              {booking.policySnapshot.cancellationRules.map((rule, i) => (
                <li key={i} className="flex justify-between">
                  <span>{rule.hoursBeforeEvent}+ hours before event</span>
                  <span className="font-semibold">{rule.refundPercent}% refund</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel Booking & Release Inventory"
        description={`Booking ${booking.bookingNumber}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-zinc-600">
            Cancelling will immediately release all allocated equipment and buffer dates back to the
            vendor’s live calendar.
          </p>
          <Textarea
            label="Cancellation Reason"
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g., Event venue changed or postponed"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep Booking
            </Button>
            <Button
              variant="danger"
              disabled={cancelReason.trim().length < 3}
              isLoading={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
            >
              Confirm Cancellation
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
