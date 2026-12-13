import { useMutation, useQuery } from '@tanstack/react-query';
import { Calendar, FileSpreadsheet, Send, User, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  fetchVendorQuotations,
  getQuotationStatusTone,
  QuotationRecord,
  respondVendorQuotationRequest,
} from '@/features/bookings/bookingApi';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useToastStore } from '@/stores/useToastStore';

interface EditableQuoteRate {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: string;
  nameSnapshot: string;
  quantity: number;
  dailyRateINR: string;
}

export function VendorQuotationsPage() {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [respondingQuote, setRespondingQuote] = useState<QuotationRecord | null>(null);
  const [editableItems, setEditableItems] = useState<EditableQuoteRate[]>([]);
  const [discountINR, setDiscountINR] = useState('0');
  const [validHours, setValidHours] = useState('72');
  const [responseNotes, setResponseNotes] = useState('');
  const pushToast = useToastStore((s) => s.pushToast);

  const quotationsQuery = useQuery({
    queryKey: ['vendor-quotations', statusFilter],
    queryFn: () => fetchVendorQuotations({ status: statusFilter, page: 1, limit: 20 }),
  });

  const openRespondModal = (quote: QuotationRecord) => {
    setRespondingQuote(quote);
    setEditableItems(
      quote.items.map((item) => ({
        itemType: item.itemType,
        sourceId: item.sourceId,
        nameSnapshot: item.nameSnapshot,
        quantity: item.quantity,
        dailyRateINR: (item.unitDailyRatePaise / 100).toFixed(2),
      })),
    );
    setDiscountINR(
      quote.priceSnapshot ? (quote.priceSnapshot.discountPaise / 100).toFixed(2) : '0',
    );
    setValidHours('72');
    setResponseNotes(quote.vendorResponseNotes || '');
  };

  const respondMutation = useMutation({
    mutationFn: (mode: 'QUOTE' | 'DECLINE') => {
      if (!respondingQuote) {
        throw new Error('No quotation selected');
      }
      if (mode === 'DECLINE') {
        return respondVendorQuotationRequest(respondingQuote._id, {
          action: 'DECLINE',
          vendorResponseNotes: responseNotes,
        });
      }

      const discountPaise = Math.max(0, Math.round((Number(discountINR) || 0) * 100));
      return respondVendorQuotationRequest(respondingQuote._id, {
        action: 'QUOTE',
        items: editableItems.map((i) => ({
          itemType: i.itemType,
          sourceId: i.sourceId,
          quantity: i.quantity,
          customUnitDailyRatePaise: Math.max(0, Math.round((Number(i.dailyRateINR) || 0) * 100)),
        })),
        discountPaise,
        validHours: Math.min(Math.max(Number(validHours) || 72, 1), 336),
        vendorResponseNotes: responseNotes,
      });
    },
    onSuccess: (updated) => {
      setRespondingQuote(null);
      pushToast({
        variant: 'success',
        title: `Quotation ${updated.quotationNumber} ${updated.status === 'DECLINED_BY_VENDOR' ? 'declined' : 'sent to customer'}`,
      });
      void quotationsQuery.refetch();
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Quotation update failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-brand-ink">
          Vendor Custom Quotations
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Review customer event requests, issue itemized revised pricing in INR, or decline requests
          outside your capacity.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {['ALL', 'REQUESTED', 'QUOTED', 'CONVERTED', 'DECLINED_BY_VENDOR', 'EXPIRED'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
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

      {quotationsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      ) : quotationsQuery.isError ? (
        <ErrorState
          title="Could not load vendor quotations"
          onRetry={() => void quotationsQuery.refetch()}
        />
      ) : !quotationsQuery.data || quotationsQuery.data.items.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-6 w-6" />}
          title="No quotation requests yet"
          description="Customers visiting your TentKart storefront can send itemized custom event inquiries here."
        />
      ) : (
        <div className="space-y-4">
          {quotationsQuery.data.items.map((quote) => {
            const cust =
              typeof quote.customerId === 'object' && quote.customerId ? quote.customerId : null;
            const canRespond = quote.status === 'REQUESTED' || quote.status === 'QUOTED';

            return (
              <Card key={quote._id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-brand-ink">
                        {quote.quotationNumber}
                      </span>
                      <Badge tone={getQuotationStatusTone(quote.status)}>{quote.status}</Badge>
                    </div>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-zinc-800">
                      <User className="h-4 w-4 text-brand-primary" />
                      {cust?.fullName || 'Customer'} ({quote.eventDetails.contactPhone})
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <Calendar className="h-3.5 w-3.5" />
                      {quote.eventDetails.eventStartDate} → {quote.eventDetails.eventEndDate} •{' '}
                      {quote.eventDetails.eventType}
                    </p>
                    {quote.eventDetails.customerNotes && (
                      <p className="text-xs text-zinc-600">
                        Customer note: {quote.eventDetails.customerNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    {quote.priceSnapshot && (
                      <div className="text-right">
                        <p className="tabular-nums-money text-lg font-extrabold text-brand-ink">
                          {formatPaiseToINR(quote.priceSnapshot.grandTotalPaise)}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {quote.items.length} item(s) • Revisions: {quote.revisionHistory.length}
                        </p>
                      </div>
                    )}

                    {canRespond && (
                      <Button size="sm" onClick={() => openRespondModal(quote)}>
                        <Send className="h-3.5 w-3.5" />
                        {quote.status === 'QUOTED' ? 'Revise Quote' : 'Issue Quote / Decline'}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(respondingQuote)}
        onClose={() => setRespondingQuote(null)}
        title={`Respond to ${respondingQuote?.quotationNumber || ''}`}
        description="Server computes GST, distance fees, and totals strictly in integer paise."
        maxWidthClass="max-w-2xl"
      >
        {respondingQuote && (
          <div className="space-y-4 text-sm">
            <div className="space-y-2">
              {editableItems.map((item, idx) => (
                <div
                  key={item.sourceId}
                  className="grid items-center gap-3 rounded-xl border border-border-subtle p-3 sm:grid-cols-[1fr_80px_130px]"
                >
                  <div>
                    <p className="font-semibold text-brand-ink">{item.nameSnapshot}</p>
                    <p className="text-xs text-zinc-500">{item.itemType}</p>
                  </div>
                  <div className="text-xs text-zinc-600">Qty: {item.quantity}</div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-zinc-500">
                      Daily Rate (INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={item.dailyRateINR}
                      onChange={(e) =>
                        setEditableItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, dailyRateINR: e.target.value } : row,
                          ),
                        )
                      }
                      className="h-9 w-full rounded-lg border border-border-subtle bg-surface-canvas px-2 font-mono text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Flat Discount (INR)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={discountINR}
                  onChange={(e) => setDiscountINR(e.target.value)}
                  className="h-9 w-full rounded-xl border border-border-subtle bg-surface-canvas px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Validity Window (Hours)
                </label>
                <input
                  type="number"
                  min="1"
                  max="336"
                  value={validHours}
                  onChange={(e) => setValidHours(e.target.value)}
                  className="h-9 w-full rounded-xl border border-border-subtle bg-surface-canvas px-3 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700">
                Vendor Terms / Decline Note
              </label>
              <textarea
                rows={2}
                value={responseNotes}
                onChange={(e) => setResponseNotes(e.target.value)}
                placeholder="Includes complimentary backup power cable or explain decline reason..."
                className="w-full rounded-xl border border-border-subtle bg-surface-canvas p-2.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="danger"
                disabled={responseNotes.trim().length < 5}
                isLoading={respondMutation.isPending}
                onClick={() => respondMutation.mutate('DECLINE')}
              >
                <XCircle className="h-4 w-4" />
                Decline Request
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setRespondingQuote(null)}>
                  Cancel
                </Button>
                <Button
                  isLoading={respondMutation.isPending}
                  onClick={() => respondMutation.mutate('QUOTE')}
                >
                  <Send className="h-4 w-4" />
                  Issue Revised Quote
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
