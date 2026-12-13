import { useMutation, useQuery } from '@tanstack/react-query';
import { Calendar, CheckCircle2, FileSpreadsheet, Store, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';
import {
  acceptQuotationRequest,
  fetchMyQuotations,
  getQuotationStatusTone,
  rejectQuotationRequest,
} from './bookingApi';

export function CustomerQuotationsPage() {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [paymentModeByQuote, setPaymentModeByQuote] = useState<Record<string, 'ADVANCE' | 'FULL'>>(
    {},
  );
  const [rejectConfirmId, setRejectConfirmId] = useState<string | null>(null);
  const pushToast = useToastStore((s) => s.pushToast);
  const navigate = useNavigate();

  const quotationsQuery = useQuery({
    queryKey: ['customer-quotations', statusFilter],
    queryFn: () => fetchMyQuotations({ status: statusFilter, page: 1, limit: 20 }),
  });

  const acceptMutation = useMutation({
    mutationFn: ({ quotationId, mode }: { quotationId: string; mode: 'ADVANCE' | 'FULL' }) =>
      acceptQuotationRequest(
        quotationId,
        mode,
        `qacc-${quotationId}-${mode}-${Math.floor(Date.now() / 1000)}`,
      ),
    onSuccess: ({ booking }) => {
      pushToast({
        variant: 'success',
        title: `Quotation converted to booking ${booking.bookingNumber}`,
        description: 'Live inventory has been reserved atomically.',
      });
      navigate(`/bookings/${booking._id}`);
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Unable to accept quotation',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (quotationId: string) => rejectQuotationRequest(quotationId),
    onSuccess: () => {
      setRejectConfirmId(null);
      pushToast({ variant: 'info', title: 'Quotation declined' });
      void quotationsQuery.refetch();
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Rejection failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-brand-ink">
            Custom Quotation Requests
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Review vendor-revised event proposals and convert accepted quotes cleanly through the
            inventory booking engine.
          </p>
        </div>
        <Link to="/bookings">
          <Button variant="outline" size="sm">
            My Bookings
          </Button>
        </Link>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Quotation status filters">
        {['ALL', 'REQUESTED', 'QUOTED', 'CONVERTED', 'DECLINED_BY_VENDOR', 'EXPIRED'].map((st) => (
          <button
            key={st}
            type="button"
            role="tab"
            aria-selected={statusFilter === st}
            onClick={() => setStatusFilter(st)}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === st
                ? 'border-brand-primary bg-brand-primary-soft text-brand-primary'
                : 'border-border-subtle bg-surface-card text-zinc-600 hover:bg-zinc-50'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {quotationsQuery.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-36 w-full rounded-2xl" />
        </div>
      ) : quotationsQuery.isError ? (
        <ErrorState
          title="Could not load custom quotations"
          onRetry={() => void quotationsQuery.refetch()}
        />
      ) : !quotationsQuery.data || quotationsQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-6 w-6" />}
          title="No custom quotations yet"
          description="Visit any vendor storefront to request a bespoke event quote tailored to your guest count and equipment list."
          actionLabel="Discover Vendors"
          onAction={() => navigate('/search')}
        />
      ) : (
        <div className="space-y-4">
          {quotationsQuery.data.items.map((quote) => {
            const vendorObj =
              typeof quote.vendorId === 'object' && quote.vendorId ? quote.vendorId : null;
            const selectedMode = paymentModeByQuote[quote._id] || 'ADVANCE';

            return (
              <Card key={quote._id} className="space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-brand-ink">
                        {quote.quotationNumber}
                      </span>
                      <Badge tone={getQuotationStatusTone(quote.status)}>{quote.status}</Badge>
                    </div>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-zinc-800">
                      <Store className="h-4 w-4 text-brand-primary" />
                      {vendorObj?.businessName || 'TentKart Partner'}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <Calendar className="h-3.5 w-3.5" />
                      {quote.eventDetails.eventStartDate} to {quote.eventDetails.eventEndDate} •{' '}
                      {quote.eventDetails.eventType}
                    </p>
                  </div>

                  {quote.priceSnapshot && (
                    <div className="text-right">
                      <p className="tabular-nums-money text-lg font-extrabold text-brand-ink">
                        {formatPaiseToINR(quote.priceSnapshot.grandTotalPaise)}
                      </p>
                      {quote.priceSnapshot.discountPaise > 0 && (
                        <p className="text-xs font-medium text-emerald-700">
                          Includes {formatPaiseToINR(quote.priceSnapshot.discountPaise)} discount
                        </p>
                      )}
                      {quote.validUntil && (
                        <p className="text-[11px] text-zinc-500">
                          Valid until {new Date(quote.validUntil).toLocaleString()}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 rounded-xl bg-surface-canvas p-3 text-xs text-zinc-700">
                  {quote.items.map((item, idx) => (
                    <span
                      key={`${item.sourceId}-${idx}`}
                      className="rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1 font-medium"
                    >
                      {item.nameSnapshot} × {item.quantity} (
                      {formatPaiseToINR(item.unitDailyRatePaise)}
                      /day)
                    </span>
                  ))}
                </div>

                {quote.vendorResponseNotes && (
                  <div className="rounded-xl bg-zinc-50 p-3 text-xs text-zinc-700">
                    <strong>Vendor Note:</strong> {quote.vendorResponseNotes}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3 text-xs">
                  <span className="text-zinc-500">
                    {quote.items.length} item(s) • Revisions: {quote.revisionHistory.length}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {quote.status === 'QUOTED' && (
                      <>
                        <select
                          aria-label="Quotation payment mode"
                          value={selectedMode}
                          onChange={(e) =>
                            setPaymentModeByQuote((prev) => ({
                              ...prev,
                              [quote._id]: e.target.value as 'ADVANCE' | 'FULL',
                            }))
                          }
                          className="h-8 rounded-lg border border-border-subtle bg-surface-canvas px-2 text-xs"
                        >
                          <option value="ADVANCE">Pay Advance</option>
                          <option value="FULL">Pay Full</option>
                        </select>
                        <Button
                          size="sm"
                          isLoading={acceptMutation.isPending}
                          onClick={() =>
                            acceptMutation.mutate({ quotationId: quote._id, mode: selectedMode })
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Accept &amp; Reserve Stock
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRejectConfirmId(quote._id)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Decline Quote
                        </Button>
                      </>
                    )}

                    {quote.status === 'CONVERTED' && quote.convertedBookingId && (
                      <Link to={`/bookings/${quote.convertedBookingId}`}>
                        <Button size="sm" variant="secondary">
                          View Converted Booking
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(rejectConfirmId)}
        onClose={() => setRejectConfirmId(null)}
        onConfirm={() => {
          if (rejectConfirmId) rejectMutation.mutate(rejectConfirmId);
        }}
        title="Decline Vendor Quotation?"
        description="Declining closes this vendor proposal. You can submit a fresh custom quote request anytime."
        confirmLabel="Decline Quote"
        isLoading={rejectMutation.isPending}
      />
    </div>
  );
}
