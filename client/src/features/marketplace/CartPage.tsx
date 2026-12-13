import { useQueries } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Info,
  Minus,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatPaiseToINR } from '@/lib/format';
import { computeCartEstimate, useCartStore } from '@/stores/useCartStore';
import { useToastStore } from '@/stores/useToastStore';
import { EquipmentImage } from './components/EquipmentImage';
import { fetchEquipmentAvailability } from './marketplaceApi';

export function CartPage() {
  const navigate = useNavigate();
  const {
    vendor,
    eventStartDate,
    eventEndDate,
    items,
    updateItemQuantity,
    removeItem,
    setCartDates,
    clearCart,
  } = useCartStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const equipmentItems = items.filter((i) => i.itemType === 'EQUIPMENT');

  const availabilityQueries = useQueries({
    queries: equipmentItems.map((item) => ({
      queryKey: ['cart-item-avail', item.sourceId, eventStartDate, eventEndDate, item.quantity],
      queryFn: () =>
        fetchEquipmentAvailability(item.sourceId, {
          startDate: eventStartDate,
          endDate: eventEndDate,
          quantity: item.quantity,
        }),
      enabled: Boolean(eventStartDate && eventEndDate),
    })),
  });

  const availById = new Map(
    equipmentItems.map((item, idx) => [item.sourceId, availabilityQueries[idx]?.data]),
  );

  const estimate = computeCartEstimate({
    vendor,
    eventStartDate,
    eventEndDate,
    items,
  });

  if (!vendor || items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <EmptyState
          title="Your TentKart cart is empty"
          description="Discover nearby approved tent houses, pick your event dates, and add equipment or packages from one vendor."
          icon={<ShoppingCart className="h-6 w-6" />}
          actionLabel="Explore Nearby Tent Houses"
          onAction={() => navigate('/search')}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-ink">Your Draft Rental Cart</h1>
          <p className="text-xs text-zinc-500">
            Single-vendor cart for{' '}
            <Link
              to={`/vendors/${vendor.slug}`}
              className="font-semibold text-brand-primary hover:underline"
            >
              {vendor.businessName} ({vendor.city})
            </Link>
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setConfirmClearOpen(true)}>
          <Trash2 className="h-4 w-4" />
          Clear Cart
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Line Items & Dates */}
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-brand-ink">
              <Calendar className="h-4 w-4 text-brand-primary" />
              Event Rental Period ({estimate.rentalDays} day{estimate.rentalDays === 1 ? '' : 's'})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Cart event start date"
                value={eventStartDate}
                onChange={(e) =>
                  setCartDates(
                    e.target.value,
                    eventEndDate < e.target.value ? e.target.value : eventEndDate,
                  )
                }
                className="rounded-xl border border-border-subtle bg-surface-canvas px-3 py-1.5 text-xs font-medium"
              />
              <span className="text-xs text-zinc-400">to</span>
              <input
                type="date"
                aria-label="Cart event end date"
                min={eventStartDate}
                value={eventEndDate}
                onChange={(e) => setCartDates(eventStartDate, e.target.value)}
                className="rounded-xl border border-border-subtle bg-surface-canvas px-3 py-1.5 text-xs font-medium"
              />
            </div>
          </Card>

          {items.map((item) => {
            const liveCheck = availById.get(item.sourceId);
            const liveInsufficient =
              liveCheck && (!liveCheck.isAvailable || item.quantity > liveCheck.availableQuantity);
            const effectiveMax = liveCheck ? liveCheck.availableQuantity : item.maxKnownAvailable;

            return (
              <Card
                key={`${item.itemType}-${item.sourceId}`}
                className="flex flex-col gap-4 p-4 sm:flex-row"
              >
                <div className="h-28 w-full shrink-0 overflow-hidden rounded-xl bg-zinc-100 sm:w-32">
                  <EquipmentImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Badge tone={item.itemType === 'PACKAGE' ? 'primary' : 'neutral'}>
                        {item.itemType}
                      </Badge>
                      <h2 className="mt-1 font-bold text-brand-ink">{item.name}</h2>
                      <p className="text-xs text-zinc-500">
                        {formatPaiseToINR(item.dailyRatePaise)}/{item.unitLabel}/day ×{' '}
                        {estimate.rentalDays} days
                        {item.securityDepositPaise > 0
                          ? ` • Deposit ${formatPaiseToINR(item.securityDepositPaise)}/${item.unitLabel}`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => removeItem(item.sourceId, item.itemType)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {liveInsufficient && (
                    <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Only {liveCheck.availableQuantity} unit(s) appear available for{' '}
                      {eventStartDate} – {eventEndDate}. Adjust quantity before checkout.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                    <div className="inline-flex items-center rounded-xl border border-border-subtle bg-surface-canvas">
                      <button
                        type="button"
                        aria-label={`Decrease cart quantity for ${item.name}`}
                        onClick={() => {
                          const res = updateItemQuantity(
                            item.sourceId,
                            item.itemType,
                            item.quantity - 1,
                          );
                          if (!res.ok && res.error) {
                            pushToast({
                              variant: 'warning',
                              title: 'Quantity limit',
                              description: res.error,
                            });
                          }
                        }}
                        disabled={item.quantity <= item.minOrderQuantity}
                        className="p-2 text-zinc-600 hover:text-brand-ink disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-8 px-2 text-center text-xs font-bold tabular-nums-money">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase cart quantity for ${item.name}`}
                        onClick={() => {
                          const res = updateItemQuantity(
                            item.sourceId,
                            item.itemType,
                            item.quantity + 1,
                          );
                          if (!res.ok && res.error) {
                            pushToast({
                              variant: 'warning',
                              title: 'Quantity limit',
                              description: res.error,
                            });
                          }
                        }}
                        disabled={effectiveMax !== null && item.quantity >= effectiveMax}
                        className="p-2 text-zinc-600 hover:text-brand-ink disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="tabular-nums-money text-sm font-bold text-brand-ink">
                      {formatPaiseToINR(item.dailyRatePaise * item.quantity * estimate.rentalDays)}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Estimate Summary Card */}
        <aside>
          <Card className="sticky top-24 space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-brand-ink">Estimated Summary</h2>
              <Badge tone="warning">Estimate Only</Badge>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <p className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  Totals below are client estimates. Exact server-verified pricing, distance fees,
                  and atomic inventory holds are computed at Checkout (Razorpay capture activates in
                  Phase 7).
                </span>
              </p>
            </div>

            <dl className="space-y-2 text-xs text-zinc-600">
              <div className="flex justify-between">
                <dt>Rental Subtotal ({estimate.rentalDays}d)</dt>
                <dd className="tabular-nums-money font-semibold text-brand-ink">
                  {formatPaiseToINR(estimate.estimatedRentalPaise)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Installation Charges</dt>
                <dd className="tabular-nums-money font-semibold text-brand-ink">
                  {formatPaiseToINR(estimate.estimatedInstallationPaise)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Base Delivery Fee (excl. distance)</dt>
                <dd className="tabular-nums-money font-semibold text-brand-ink">
                  {formatPaiseToINR(estimate.baseDeliveryEstimatePaise)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Provisional GST (18%)</dt>
                <dd className="tabular-nums-money font-semibold text-brand-ink">
                  {formatPaiseToINR(estimate.estimatedGstPaise)}
                </dd>
              </div>
              <div className="flex justify-between rounded-lg bg-teal-50 px-2.5 py-2 text-teal-900">
                <dt className="font-medium">Refundable Security Deposit</dt>
                <dd className="tabular-nums-money font-bold">
                  {formatPaiseToINR(estimate.estimatedDepositPaise)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-border-subtle pt-2 text-sm font-bold text-brand-ink">
                <dt>Estimated Total</dt>
                <dd className="tabular-nums-money">
                  {formatPaiseToINR(estimate.estimatedGrandTotalPaise)}
                </dd>
              </div>
              <div className="flex justify-between text-xs font-semibold text-brand-primary">
                <dt>Est. Advance ({estimate.advancePercent}%)</dt>
                <dd className="tabular-nums-money">
                  {formatPaiseToINR(estimate.estimatedAdvancePaise)}
                </dd>
              </div>
            </dl>

            <Link to="/checkout" className="block">
              <Button size="lg" className="w-full">
                Proceed to Checkout
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>

            <Link
              to={`/vendors/${vendor.slug}`}
              className="block text-center text-xs font-semibold text-brand-primary hover:underline"
            >
              + Add more items from {vendor.businessName}
            </Link>
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          clearCart();
          setConfirmClearOpen(false);
          pushToast({ variant: 'info', title: 'Cart cleared' });
        }}
        title="Clear Draft Rental Cart?"
        description={`Remove all ${items.length} item(s) for ${vendor.businessName} from your cart?`}
        confirmLabel="Clear Cart"
      />
    </div>
  );
}
