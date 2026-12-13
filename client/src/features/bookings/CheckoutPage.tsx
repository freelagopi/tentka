import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  ShieldCheck,
  TimerReset,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { EquipmentImage } from '@/features/marketplace/components/EquipmentImage';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatDistanceMeters, formatPaiseToINR } from '@/lib/format';
import { useAuthStore } from '@/stores/useAuthStore';
import { useCartStore } from '@/stores/useCartStore';
import { useLocationStore } from '@/stores/useLocationStore';
import { useToastStore } from '@/stores/useToastStore';
import {
  createBookingRequest,
  createInventoryHold,
  InventoryHoldSummary,
  previewBookingQuote,
  releaseInventoryHold,
} from './bookingApi';

const checkoutSchema = z.object({
  eventType: z.string().trim().min(2, 'Enter event type').max(80),
  venueAddress: z.string().trim().min(5, 'Enter complete venue address').max(400),
  venueLat: z.coerce.number().min(-90).max(90),
  venueLng: z.coerce.number().min(-180).max(180),
  contactPhone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{8,16}$/, 'Enter a valid 10-digit mobile number'),
  notes: z.string().trim().max(1000).optional().default(''),
  paymentMode: z.enum(['ADVANCE', 'FULL']),
});

type CheckoutFormValues = z.infer<typeof checkoutSchema>;

function generateClientIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `chk-${crypto.randomUUID()}`;
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutPage() {
  const { vendor, eventStartDate, eventEndDate, items, clearCart } = useCartStore();
  const { city, locality, lat, lng } = useLocationStore();
  const user = useAuthStore((s) => s.user);
  const pushToast = useToastStore((s) => s.pushToast);
  const navigate = useNavigate();

  const [activeHold, setActiveHold] = useState<InventoryHoldSummary | null>(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState<number>(0);

  const draftSignature = useMemo(
    () =>
      JSON.stringify({
        vendorId: vendor?._id,
        eventStartDate,
        eventEndDate,
        items: items.map((i) => ({ t: i.itemType, id: i.sourceId, q: i.quantity })),
      }),
    [vendor?._id, eventStartDate, eventEndDate, items],
  );

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateClientIdempotencyKey(),
  );

  useEffect(() => {
    setIdempotencyKey(generateClientIdempotencyKey());
  }, [draftSignature]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      eventType: 'Wedding Reception',
      venueAddress: `${locality}, ${city}`,
      venueLat: lat ?? 12.9784,
      venueLng: lng ?? 77.6412,
      contactPhone: user?.phone || '+919876543210',
      notes: '',
      paymentMode: 'ADVANCE',
    },
  });

  const watchedLng = watch('venueLng');
  const watchedLat = watch('venueLat');
  const watchedPaymentMode = watch('paymentMode');

  useEffect(() => {
    if (!activeHold) {
      setHoldSecondsLeft(0);
      return;
    }
    const updateCountdown = () => {
      const diffSec = Math.max(
        0,
        Math.floor((new Date(activeHold.expiresAt).getTime() - Date.now()) / 1000),
      );
      setHoldSecondsLeft(diffSec);
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [activeHold]);

  const mappedItems = useMemo(
    () =>
      items.map((item) => ({
        itemType: item.itemType,
        sourceId: item.sourceId,
        quantity: item.quantity,
      })),
    [items],
  );

  const previewQuery = useQuery({
    queryKey: [
      'booking-quote-preview',
      vendor?._id,
      eventStartDate,
      eventEndDate,
      mappedItems,
      watchedLng,
      watchedLat,
      watchedPaymentMode,
    ],
    enabled: Boolean(
      vendor &&
      eventStartDate &&
      eventEndDate &&
      mappedItems.length > 0 &&
      Number.isFinite(watchedLng) &&
      Number.isFinite(watchedLat),
    ),
    queryFn: () =>
      previewBookingQuote({
        vendorId: vendor!._id,
        eventStartDate,
        eventEndDate,
        items: mappedItems,
        venueCoordinates: [Number(watchedLng), Number(watchedLat)],
        paymentMode: watchedPaymentMode,
      }),
    retry: false,
  });

  const holdMutation = useMutation({
    mutationFn: () =>
      createInventoryHold({
        vendorId: vendor!._id,
        eventStartDate,
        eventEndDate,
        items: mappedItems,
      }),
    onSuccess: (hold) => {
      setActiveHold(hold);
      pushToast({
        variant: 'success',
        title: `Inventory locked for ${hold.holdDurationMinutes} minutes`,
        description: 'Complete booking submission before the reservation countdown ends.',
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Unable to lock inventory hold',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const releaseHoldMutation = useMutation({
    mutationFn: (holdId: string) => releaseInventoryHold(holdId),
    onSuccess: () => {
      setActiveHold(null);
      pushToast({ variant: 'info', title: 'Inventory hold released cleanly' });
      void previewQuery.refetch();
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Could not release hold',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const createBookingMutation = useMutation({
    mutationFn: (values: CheckoutFormValues) =>
      createBookingRequest(
        {
          vendorId: vendor!._id,
          eventType: values.eventType,
          eventStartDate,
          eventEndDate,
          venueAddress: values.venueAddress,
          venueCoordinates: [Number(values.venueLng), Number(values.venueLat)],
          contactPhone: values.contactPhone,
          notes: values.notes,
          paymentMode: values.paymentMode,
          items: mappedItems,
          holdId: activeHold && holdSecondsLeft > 0 ? activeHold.holdId : undefined,
        },
        idempotencyKey,
      ),
    onSuccess: ({ booking, replayed }) => {
      clearCart();
      setActiveHold(null);
      pushToast({
        variant: 'success',
        title: replayed ? 'Existing booking returned' : `Booking ${booking.bookingNumber} created`,
        description:
          'Inventory is allocated cleanly and awaiting Phase 7 payment capture verification.',
      });
      navigate(`/bookings/${booking._id}`);
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Booking submission failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  if (!vendor || items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <Card className="p-8 text-center">
          <h1 className="text-xl font-bold text-brand-ink">Your cart is empty</h1>
          <p className="mt-2 text-sm text-zinc-600">
            Select equipment or event packages from a verified TentKart vendor before checking out.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/search">
              <Button>Explore Vendors</Button>
            </Link>
            <Link to="/bookings">
              <Button variant="outline">View My Bookings</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const quote = previewQuery.data;
  const minsLeft = Math.floor(holdSecondsLeft / 60);
  const secsLeft = String(holdSecondsLeft % 60).padStart(2, '0');

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-brand-ink">
            Authoritative Booking Checkout
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Vendor: <strong>{vendor.businessName}</strong> • {eventStartDate} to {eventEndDate}
          </p>
        </div>
        <Link to="/cart">
          <Button variant="outline" size="sm">
            Edit Cart
          </Button>
        </Link>
      </div>

      {/* Stepper */}
      <div className="grid gap-2 rounded-2xl border border-border-subtle bg-surface-card p-3 text-xs sm:grid-cols-3">
        <div className="flex items-center gap-2 rounded-xl bg-surface-canvas px-3 py-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-primary font-mono text-[11px] font-bold text-white">
            1
          </span>
          <span className="font-semibold text-brand-ink">Optional 15m Stock Hold</span>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-surface-canvas px-3 py-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-secondary font-mono text-[11px] font-bold text-white">
            2
          </span>
          <span className="font-semibold text-brand-ink">Venue &amp; Server Quote Preview</span>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-surface-canvas px-3 py-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-700 font-mono text-[11px] font-bold text-white">
            3
          </span>
          <span className="font-semibold text-brand-ink">Confirm Pending Payment</span>
        </div>
      </div>

      {/* Hold Lock Banner */}
      <Card className="border-amber-200 bg-amber-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              {activeHold && holdSecondsLeft > 0 ? (
                <>
                  <p className="text-sm font-bold text-amber-950">
                    Temporary Inventory Hold Active — Expires in{' '}
                    <span className="font-mono">
                      {minsLeft}:{secsLeft}
                    </span>
                  </p>
                  <p className="text-xs text-amber-800">
                    Hold ID: <span className="font-mono">{activeHold.holdId}</span>. Your cart items
                    and setup/pickup buffer days are locked atomically.
                  </p>
                </>
              ) : activeHold && holdSecondsLeft === 0 ? (
                <>
                  <p className="text-sm font-bold text-red-800">Inventory Hold Expired</p>
                  <p className="text-xs text-red-700">
                    Your temporary reservation elapsed. Lock a new hold or submit directly to
                    revalidate live stock.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-amber-950">
                    Optional: Lock 15-Minute Inventory Hold Before Submitting
                  </p>
                  <p className="text-xs text-amber-800">
                    Guarantees stock won’t be taken by simultaneous orders while reviewing your
                    venue details.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeHold && holdSecondsLeft > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                isLoading={releaseHoldMutation.isPending}
                onClick={() => releaseHoldMutation.mutate(activeHold.holdId)}
              >
                <TimerReset className="h-4 w-4" />
                Release Hold
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={holdMutation.isPending}
                onClick={() => holdMutation.mutate()}
              >
                <Lock className="h-4 w-4" />
                Lock 15m Hold
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        {/* Left: Venue Form & Items */}
        <form
          id="checkout-booking-form"
          onSubmit={handleSubmit((values) => createBookingMutation.mutate(values))}
          className="space-y-6"
        >
          <Card className="space-y-4 p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
              <MapPin className="h-4 w-4 text-brand-primary" />
              Event Venue &amp; Contact Details
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Event Type"
                error={errors.eventType?.message}
                {...register('eventType')}
              />
              <Input
                label="On-Site Contact Phone"
                error={errors.contactPhone?.message}
                {...register('contactPhone')}
              />
            </div>

            <Textarea
              label="Full Event Venue Address"
              rows={2}
              error={errors.venueAddress?.message}
              {...register('venueAddress')}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Venue Latitude"
                type="number"
                step="any"
                className="font-mono text-xs"
                error={errors.venueLat?.message}
                {...register('venueLat')}
              />
              <Input
                label="Venue Longitude"
                type="number"
                step="any"
                className="font-mono text-xs"
                error={errors.venueLng?.message}
                {...register('venueLng')}
              />
            </div>

            <Textarea
              label="Setup Instructions / Notes (Optional)"
              rows={2}
              placeholder="Gate width, preferred delivery timing, generator placement..."
              {...register('notes')}
            />

            <div className="border-t border-border-subtle pt-3">
              <p className="mb-2 text-xs font-semibold text-zinc-700">Payment Schedule Option</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border-subtle p-3 hover:bg-zinc-50">
                  <input
                    type="radio"
                    value="ADVANCE"
                    {...register('paymentMode')}
                    className="mt-1 accent-brand-primary"
                  />
                  <div>
                    <p className="text-sm font-semibold text-brand-ink">Advance Booking Payment</p>
                    <p className="text-xs text-zinc-500">
                      Pay configured advance percentage; settle balance before dispatch.
                    </p>
                  </div>
                </label>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border-subtle p-3 hover:bg-zinc-50">
                  <input
                    type="radio"
                    value="FULL"
                    {...register('paymentMode')}
                    className="mt-1 accent-brand-primary"
                  />
                  <div>
                    <p className="text-sm font-semibold text-brand-ink">Full Upfront Amount</p>
                    <p className="text-xs text-zinc-500">
                      Settle 100% of rental charges, taxes &amp; refundable deposit upfront.
                    </p>
                  </div>
                </label>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-brand-ink">
              <Calendar className="h-4 w-4 text-brand-secondary" />
              Selected Equipment &amp; Buffer Verification
            </h2>
            <div className="divide-y divide-border-subtle">
              {items.map((item) => (
                <div
                  key={`${item.itemType}-${item.sourceId}`}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-11 w-14 shrink-0 overflow-hidden rounded-lg bg-zinc-100">
                      <EquipmentImage
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-brand-ink">{item.name}</p>
                      <p className="text-xs text-zinc-500">
                        {item.itemType} × {item.quantity} unit(s)
                      </p>
                    </div>
                  </div>
                  <Badge tone="neutral" className="shrink-0">
                    {formatPaiseToINR(item.dailyRatePaise)}/day
                  </Badge>
                </div>
              ))}
            </div>

            {quote && (
              <div className="mt-4 rounded-xl bg-zinc-50 p-3 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span>Expanded Buffer Availability Check</span>
                  {quote.allItemsAvailable || activeHold ? (
                    <span className="flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Sufficient Stock
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-red-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> Stock Conflict Detected
                    </span>
                  )}
                </div>
                <p className="mt-1 text-zinc-500">
                  Includes vendor setup &amp; pickup buffers in timezone {quote.vendorTimezone}.
                </p>
              </div>
            )}
          </Card>
        </form>

        {/* Right: Authoritative Server Pricing Summary */}
        <div className="space-y-4">
          <Card className="sticky top-24 space-y-4 p-6">
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h2 className="text-base font-bold text-brand-ink">Server-Verified Quote</h2>
              <Badge tone="teal">Integer Paise Engine</Badge>
            </div>

            {previewQuery.isLoading ? (
              <div className="space-y-2 py-6">
                <div className="h-4 w-2/3 animate-pulse rounded bg-zinc-200" />
                <div className="h-4 w-full animate-pulse rounded bg-zinc-200" />
                <div className="h-4 w-5/6 animate-pulse rounded bg-zinc-200" />
              </div>
            ) : previewQuery.isError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                <p className="font-semibold">Unable to compute authoritative quote</p>
                <p className="mt-1">{extractApiErrorMessage(previewQuery.error)}</p>
              </div>
            ) : quote ? (
              <>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-zinc-600">
                    <span>Equipment Subtotal ({quote.rentalDays} days)</span>
                    <span className="tabular-nums-money font-medium text-brand-ink">
                      {formatPaiseToINR(quote.priceSnapshot.equipmentSubtotalPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-600">
                    <span>
                      Delivery ({formatDistanceMeters(quote.priceSnapshot.deliveryDistanceMeters)},{' '}
                      {quote.priceSnapshot.distanceCalculationMethod === 'STRAIGHT_LINE_ESTIMATE'
                        ? 'Estimated'
                        : 'Road'}
                      )
                    </span>
                    <span className="tabular-nums-money font-medium text-brand-ink">
                      {formatPaiseToINR(quote.priceSnapshot.deliveryFeePaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-600">
                    <span>Installation &amp; Setup</span>
                    <span className="tabular-nums-money font-medium text-brand-ink">
                      {formatPaiseToINR(quote.priceSnapshot.installationFeePaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-zinc-600">
                    <span>
                      Provisional GST ({(quote.priceSnapshot.gstRateBps / 100).toFixed(2)}%)
                    </span>
                    <span className="tabular-nums-money font-medium text-brand-ink">
                      {formatPaiseToINR(quote.priceSnapshot.gstAmountPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-teal-50 px-2.5 py-2 text-teal-900">
                    <span className="font-medium">Refundable Security Deposit (Separate)</span>
                    <span className="tabular-nums-money font-bold">
                      {formatPaiseToINR(quote.priceSnapshot.securityDepositPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border-subtle pt-3 text-base font-extrabold text-brand-ink">
                    <span>Grand Total Payable</span>
                    <span className="tabular-nums-money">
                      {formatPaiseToINR(quote.priceSnapshot.grandTotalPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-zinc-600">
                    <span>
                      Due Now (
                      {quote.priceSnapshot.paymentMode === 'FULL'
                        ? '100%'
                        : `${quote.priceSnapshot.advancePercent}% Advance`}
                      )
                    </span>
                    <span className="tabular-nums-money font-semibold text-brand-primary">
                      {formatPaiseToINR(quote.priceSnapshot.advancePayablePaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span>Remaining Balance Later</span>
                    <span className="tabular-nums-money">
                      {formatPaiseToINR(quote.priceSnapshot.balancePayablePaise)}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
                  <strong>Tax &amp; Payment Notice:</strong> {quote.policySnapshot.taxTreatmentNote}
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-[11px] text-zinc-600">
                  <div className="flex items-center justify-between gap-2 font-semibold text-zinc-800">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-brand-secondary" />
                      Razorpay Checkout Capture
                    </span>
                    <Badge tone="warning">Coming Soon • Phase 7</Badge>
                  </div>
                  <p className="mt-1">
                    Submitting creates your booking in <code>PENDING_PAYMENT</code> and reserves
                    inventory. Live payment capture activates in Phase 7.
                  </p>
                </div>

                <Button
                  type="submit"
                  form="checkout-booking-form"
                  className="w-full"
                  size="lg"
                  isLoading={createBookingMutation.isPending}
                >
                  Confirm Booking &amp; Allocate Inventory
                </Button>
                <p className="text-center font-mono text-[10px] text-zinc-400">
                  Idempotency Key: {idempotencyKey}
                </p>
              </>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}
