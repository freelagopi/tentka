import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BadgeCheck,
  Calendar,
  Clock,
  Info,
  MapPin,
  MessageSquare,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Star,
  Truck,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Skeleton, SkeletonCardGrid } from '@/components/ui/Skeleton';
import { Textarea } from '@/components/ui/Textarea';
import { createQuotationRequest } from '@/features/bookings/bookingApi';
import { extractApiErrorMessage } from '@/lib/axios';
import { formatPaiseToINR } from '@/lib/format';
import { useAuthStore } from '@/stores/useAuthStore';
import { CartItem, CartVendorInfo, computeCartEstimate, useCartStore } from '@/stores/useCartStore';
import { useLocationStore } from '@/stores/useLocationStore';
import { useToastStore } from '@/stores/useToastStore';
import { EquipmentImage } from './components/EquipmentImage';
import { SwitchVendorModal } from './components/SwitchVendorModal';
import { fetchVendorStorefront, StorefrontEquipment, StorefrontPackage } from './marketplaceApi';

export function VendorStorefrontPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const { city, locality, lat, lng, eventStartDate, eventEndDate, setDates } = useLocationStore();
  const {
    vendor: cartVendor,
    eventStartDate: cartStart,
    eventEndDate: cartEnd,
    attemptAddItem,
    replaceCartWithItem,
    items: cartItems,
  } = useCartStore();
  const user = useAuthStore((s) => s.user);
  const pushToast = useToastStore((s) => s.pushToast);

  const [activeCategoryId, setActiveCategoryId] = useState<string>('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [quoteEventType, setQuoteEventType] = useState('Wedding Reception');
  const [quoteVenueAddress, setQuoteVenueAddress] = useState(`${locality}, ${city}`);
  const [quotePhone, setQuotePhone] = useState(user?.phone || '+919876543210');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteSelectedEquipmentId, setQuoteSelectedEquipmentId] = useState('');
  const [quoteSelectedQty, setQuoteSelectedQty] = useState(10);
  const [pendingSwitch, setPendingSwitch] = useState<{
    vendor: CartVendorInfo;
    item: CartItem;
    existingVendorName: string;
    newVendorName: string;
  } | null>(null);

  const storefrontQuery = useQuery({
    queryKey: ['vendor-storefront', slug, eventStartDate, eventEndDate, activeCategoryId],
    queryFn: () =>
      fetchVendorStorefront(slug, {
        startDate: eventStartDate,
        endDate: eventEndDate,
        categoryId: activeCategoryId || undefined,
      }),
    enabled: Boolean(slug),
  });

  const quoteMutation = useMutation({
    mutationFn: () => {
      const currentEquipment = storefrontQuery.data?.equipment || [];
      const currentVendor = storefrontQuery.data?.vendor;
      const sameVendorCartItems = cartVendor?._id === currentVendor?._id ? cartItems : [];
      const fallbackEq =
        currentEquipment.find((e) => e._id === quoteSelectedEquipmentId) || currentEquipment[0];
      const payloadItems =
        sameVendorCartItems.length > 0
          ? sameVendorCartItems.map((i) => ({
              itemType: i.itemType,
              sourceId: i.sourceId,
              quantity: i.quantity,
            }))
          : fallbackEq
            ? [
                {
                  itemType: 'EQUIPMENT' as const,
                  sourceId: fallbackEq._id,
                  quantity: quoteSelectedQty,
                },
              ]
            : [];

      return createQuotationRequest({
        vendorId: currentVendor!._id,
        eventType: quoteEventType,
        eventStartDate,
        eventEndDate,
        venueAddress: quoteVenueAddress,
        venueCoordinates: [lng ?? 77.6412, lat ?? 12.9784],
        contactPhone: quotePhone,
        customerNotes: quoteNotes,
        items: payloadItems,
      });
    },
    onSuccess: (quotation) => {
      setQuoteModalOpen(false);
      pushToast({
        variant: 'success',
        title: `Quotation ${quotation.quotationNumber} sent`,
        description: 'Vendor will review your requirements and issue a revised quote.',
      });
      navigate('/quotations');
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Quotation request failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const getQtyForEquipment = (eq: StorefrontEquipment): number => {
    return quantities[eq._id] ?? eq.minOrderQuantity;
  };

  const adjustQty = (eq: StorefrontEquipment, delta: number) => {
    const current = getQtyForEquipment(eq);
    const maxAllowed = eq.availability?.availableQuantity ?? eq.totalQuantity;
    const next = Math.max(
      eq.minOrderQuantity,
      Math.min(maxAllowed || eq.minOrderQuantity, current + delta),
    );
    setQuantities((prev) => ({ ...prev, [eq._id]: next }));
  };

  const buildVendorMeta = (): CartVendorInfo | null => {
    const v = storefrontQuery.data?.vendor;
    if (!v) return null;
    return {
      _id: v._id,
      businessName: v.businessName,
      slug: v.slug,
      city: v.address.city,
      advancePaymentPercent: v.pricingConfig.advancePaymentPercent,
      baseDeliveryFeePaise: v.pricingConfig.baseDeliveryFeePaise,
      defaultInstallationFeePaise: v.pricingConfig.defaultInstallationFeePaise,
    };
  };

  const handleAddEquipment = (eq: StorefrontEquipment) => {
    const vendorMeta = buildVendorMeta();
    if (!vendorMeta) return;

    const maxAvail = eq.availability ? eq.availability.availableQuantity : eq.totalQuantity;
    const qty = getQtyForEquipment(eq);
    const item: CartItem = {
      itemType: 'EQUIPMENT',
      sourceId: eq._id,
      name: eq.name,
      imageUrl: eq.images?.[0]?.url || null,
      unitLabel: eq.unitLabel,
      dailyRatePaise: eq.dailyRatePaise,
      installationChargePaise: eq.installationChargePaise,
      securityDepositPaise: eq.securityDepositPaise,
      quantity: qty,
      minOrderQuantity: eq.minOrderQuantity,
      maxKnownAvailable: maxAvail,
    };

    const outcome = attemptAddItem(vendorMeta, item, {
      startDate: eventStartDate,
      endDate: eventEndDate,
    });

    if (outcome.status === 'VENDOR_CONFLICT') {
      setPendingSwitch({
        vendor: vendorMeta,
        item,
        existingVendorName: outcome.existingVendorName,
        newVendorName: outcome.newVendorName,
      });
    } else if (outcome.status === 'VALIDATION_ERROR') {
      pushToast({ variant: 'warning', title: 'Cannot add item', description: outcome.message });
    } else {
      pushToast({ variant: 'success', title: 'Added to Cart', description: outcome.message });
    }
  };

  const handleAddPackage = (pkg: StorefrontPackage) => {
    const vendorMeta = buildVendorMeta();
    if (!vendorMeta) return;

    const maxAvail = pkg.availability ? pkg.availability.availableQuantity : 1;
    const item: CartItem = {
      itemType: 'PACKAGE',
      sourceId: pkg._id,
      name: pkg.name,
      imageUrl: pkg.images?.[0]?.url || null,
      unitLabel: 'Package',
      dailyRatePaise: pkg.packageDailyRatePaise,
      installationChargePaise: pkg.installationChargePaise,
      securityDepositPaise: pkg.securityDepositPaise,
      quantity: 1,
      minOrderQuantity: 1,
      maxKnownAvailable: maxAvail,
    };

    const outcome = attemptAddItem(vendorMeta, item, {
      startDate: eventStartDate,
      endDate: eventEndDate,
    });

    if (outcome.status === 'VENDOR_CONFLICT') {
      setPendingSwitch({
        vendor: vendorMeta,
        item,
        existingVendorName: outcome.existingVendorName,
        newVendorName: outcome.newVendorName,
      });
    } else if (outcome.status === 'VALIDATION_ERROR') {
      pushToast({ variant: 'warning', title: 'Package unavailable', description: outcome.message });
    } else {
      pushToast({
        variant: 'success',
        title: 'Package added to Cart',
        description: outcome.message,
      });
    }
  };

  if (storefrontQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-60 w-full rounded-3xl" />
        <SkeletonCardGrid count={3} />
      </div>
    );
  }

  if (storefrontQuery.isError || !storefrontQuery.data) {
    return (
      <ErrorState
        title="Vendor Storefront Unavailable"
        message="This tent house storefront could not be loaded or is not currently approved for bookings."
        onRetry={() => void storefrontQuery.refetch()}
      />
    );
  }

  const { vendor, rentalDays, categories, equipment, packages } = storefrontQuery.data;
  const hasCartForVendor = cartVendor?._id === vendor._id && cartItems.length > 0;
  const cartEstimate = computeCartEstimate({
    vendor: cartVendor,
    eventStartDate: cartStart,
    eventEndDate: cartEnd,
    items: cartItems,
  });

  return (
    <div className="space-y-8 pb-12">
      {/* Vendor Banner & Profile Header */}
      <section className="overflow-hidden rounded-3xl border border-border-subtle bg-surface-card shadow-xs">
        <div className="relative h-52 w-full bg-zinc-100 sm:h-64">
          <EquipmentImage
            src={vendor.bannerImages?.[0]?.url || vendor.logo?.url}
            alt={vendor.businessName}
            className="h-full w-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/80 via-zinc-950/25 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 flex flex-col justify-between gap-4 text-white sm:bottom-6 sm:left-6 sm:right-6 sm:flex-row sm:items-end">
            <div className="flex items-end gap-3.5">
              {vendor.logo?.url && (
                <div className="hidden h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-white/80 bg-white shadow-md sm:block">
                  <img
                    src={vendor.logo.url}
                    alt={`${vendor.businessName} logo`}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="teal" className="bg-white/95 text-brand-secondary">
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Verified Tent House
                  </Badge>
                  {vendor.ratingSummary.count > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-bold">
                      {vendor.ratingSummary.average.toFixed(1)}
                      <Star className="h-3 w-3 fill-current" />
                      <span className="font-normal opacity-90">
                        ({vendor.ratingSummary.count} reviews)
                      </span>
                    </span>
                  ) : (
                    <Badge tone="neutral" className="bg-white/90 text-brand-ink">
                      Verified Storefront
                    </Badge>
                  )}
                </div>
                <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
                  {vendor.businessName}
                </h1>
                <p className="flex items-center gap-1.5 text-xs text-zinc-200 sm:text-sm">
                  <MapPin className="h-4 w-4 shrink-0 text-orange-400" />
                  {vendor.address.line1}, {vendor.address.city}, {vendor.address.state} –{' '}
                  {vendor.address.pincode} • Delivers within {vendor.serviceRadiusKm} km
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                className="border-white/40 bg-white/95 text-brand-ink hover:bg-white"
                onClick={() => setQuoteModalOpen(true)}
              >
                <MessageSquare className="h-4 w-4 text-brand-primary" />
                Request Custom Quote
              </Button>
              {cartItems.length > 0 && (
                <Link to="/cart">
                  <Button size="sm">
                    <ShoppingBag className="h-4 w-4" />
                    View Cart ({cartItems.length})
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Policy & Date Strip */}
        <div className="grid gap-4 border-t border-border-subtle p-5 sm:grid-cols-3">
          <div className="flex items-start gap-3">
            <Truck className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary" />
            <div className="text-xs">
              <p className="font-semibold text-brand-ink">Delivery &amp; Setup Policy</p>
              <p className="mt-0.5 text-zinc-500">
                Base delivery {formatPaiseToINR(vendor.pricingConfig.baseDeliveryFeePaise)} +{' '}
                {formatPaiseToINR(vendor.pricingConfig.perKmDeliveryFeePaise)}/km (road distance at
                checkout).
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-brand-secondary" />
            <div className="text-xs">
              <p className="font-semibold text-brand-ink">Advance Payment Terms</p>
              <p className="mt-0.5 text-zinc-500">
                Book with {vendor.pricingConfig.advancePaymentPercent}% advance or 100% full payment
                ({vendor.timezone}).
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl border border-border-subtle bg-surface-canvas p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-brand-ink">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-brand-primary" />
                Checking Dates ({rentalDays || 1} day{rentalDays === 1 ? '' : 's'})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Storefront start date"
                value={eventStartDate}
                onChange={(e) =>
                  setDates(
                    e.target.value,
                    eventEndDate < e.target.value ? e.target.value : eventEndDate,
                  )
                }
                className="w-full rounded-lg border border-border-subtle bg-white px-2 py-1 text-xs"
              />
              <span>–</span>
              <input
                type="date"
                aria-label="Storefront end date"
                min={eventStartDate}
                value={eventEndDate}
                onChange={(e) => setDates(eventStartDate, e.target.value)}
                className="w-full rounded-lg border border-border-subtle bg-white px-2 py-1 text-xs"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Informational Disclaimer Banner */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-orange-200 bg-brand-primary-soft px-4 py-3 text-xs text-orange-950">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" />
        <p>
          Quantities shown below reflect confirmed allocations, active holds, and setup/pickup
          buffer days in <strong>{vendor.timezone}</strong>. Exact pricing and atomic inventory
          holds are locked at checkout.
        </p>
      </div>

      {/* Category Filter Tabs */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Equipment categories"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeCategoryId === ''}
          onClick={() => setActiveCategoryId('')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            activeCategoryId === ''
              ? 'bg-brand-ink text-white'
              : 'border border-border-subtle bg-surface-card text-zinc-700 hover:bg-zinc-50'
          }`}
        >
          All Equipment
        </button>
        {categories.map((cat) => (
          <button
            key={cat._id}
            type="button"
            role="tab"
            aria-selected={activeCategoryId === cat._id}
            onClick={() => setActiveCategoryId(cat._id)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeCategoryId === cat._id
                ? 'bg-brand-primary text-white'
                : 'border border-border-subtle bg-surface-card text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Main Content Grid + Optional Sticky Cart Summary */}
      <div
        className={
          hasCartForVendor ? 'grid gap-6 lg:grid-cols-[1fr_320px] lg:items-start' : 'space-y-8'
        }
      >
        <div className="space-y-8 min-w-0">
          {/* Equipment Catalogue */}
          <section aria-labelledby="catalogue-heading" className="space-y-4">
            <h2 id="catalogue-heading" className="text-xl font-bold text-brand-ink">
              Rental Equipment Catalogue ({equipment.length})
            </h2>

            {equipment.length === 0 ? (
              <EmptyState
                title="No equipment in this category"
                description="Select All Equipment above to browse this vendor's complete inventory."
                actionLabel="Show All Equipment"
                onAction={() => setActiveCategoryId('')}
              />
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {equipment.map((eq) => {
                  const availQty = eq.availability
                    ? eq.availability.availableQuantity
                    : eq.totalQuantity;
                  const isAvailable = eq.availability
                    ? eq.availability.isAvailableForDates
                    : eq.totalQuantity >= eq.minOrderQuantity;
                  const selectedQty = getQtyForEquipment(eq);

                  return (
                    <Card
                      key={eq._id}
                      className={`flex flex-col gap-4 p-4 transition-colors sm:flex-row ${
                        !isAvailable ? 'bg-zinc-50/80 opacity-80' : 'hover:border-brand-primary/40'
                      }`}
                    >
                      <div className="relative h-40 w-full shrink-0 overflow-hidden rounded-xl bg-zinc-100 sm:h-44 sm:w-40">
                        <EquipmentImage
                          src={eq.images?.[0]?.url}
                          alt={eq.name}
                          className="h-full w-full"
                        />
                        <Badge
                          tone={isAvailable ? 'success' : 'danger'}
                          className="absolute left-2.5 top-2.5 bg-white/95"
                        >
                          {isAvailable ? `${availQty} available` : 'Unavailable'}
                        </Badge>
                      </div>

                      <div className="flex flex-1 flex-col justify-between min-w-0">
                        <div className="space-y-1.5">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-primary">
                            {eq.categoryName}
                          </span>
                          <h3 className="text-base font-bold text-brand-ink">{eq.name}</h3>
                          <p className="line-clamp-2 text-xs text-zinc-600">{eq.description}</p>

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {eq.specifications.map((spec) => (
                              <span
                                key={`${spec.key}-${spec.value}`}
                                className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-700"
                              >
                                {spec.key}: {spec.value}
                              </span>
                            ))}
                            {(eq.setupBufferDays > 0 || eq.pickupBufferDays > 0) && (
                              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                Buffer: {eq.setupBufferDays}d setup / {eq.pickupBufferDays}d pickup
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                          <div>
                            <p className="tabular-nums-money text-base font-extrabold text-brand-ink">
                              {formatPaiseToINR(eq.dailyRatePaise)}
                              <span className="font-sans text-xs font-normal text-zinc-500">
                                /{eq.unitLabel}/day
                              </span>
                            </p>
                            {eq.securityDepositPaise > 0 && (
                              <p className="text-[11px] text-zinc-500">
                                Deposit: {formatPaiseToINR(eq.securityDepositPaise)}/{eq.unitLabel}
                              </p>
                            )}
                          </div>

                          {isAvailable ? (
                            <div className="flex items-center gap-2">
                              <div
                                className="inline-flex items-center rounded-xl border border-border-subtle bg-surface-canvas"
                                role="group"
                                aria-label={`Quantity for ${eq.name}`}
                              >
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity for ${eq.name}`}
                                  onClick={() => adjustQty(eq, -1)}
                                  disabled={selectedQty <= eq.minOrderQuantity}
                                  className="p-2 text-zinc-600 hover:text-brand-ink disabled:opacity-40 cursor-pointer"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="min-w-8 px-1 text-center text-xs font-bold tabular-nums-money">
                                  {selectedQty}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity for ${eq.name}`}
                                  onClick={() => adjustQty(eq, 1)}
                                  disabled={selectedQty >= availQty}
                                  className="p-2 text-zinc-600 hover:text-brand-ink disabled:opacity-40 cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <Button size="sm" onClick={() => handleAddEquipment(eq)}>
                                Add to Cart
                              </Button>
                            </div>
                          ) : (
                            <Badge tone="danger">Sold Out for Dates</Badge>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Predefined Event Packages */}
          {packages.length > 0 && (
            <section id="packages" aria-labelledby="packages-heading" className="space-y-4">
              <h2 id="packages-heading" className="text-xl font-bold text-brand-ink">
                Predefined Event Packages ({packages.length})
              </h2>
              <div className="grid gap-5 md:grid-cols-2">
                {packages.map((pkg) => {
                  const isPkgAvailable = pkg.availability
                    ? pkg.availability.isAvailableForDates
                    : true;
                  return (
                    <Card key={pkg._id} className="flex flex-col justify-between gap-4 p-5">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <Badge tone="primary">
                              <Package className="h-3 w-3" />
                              {pkg.eventType} • Up to {pkg.guestCapacity} Guests
                            </Badge>
                            <h3 className="mt-2 text-lg font-bold text-brand-ink">{pkg.name}</h3>
                          </div>
                          <Badge tone={isPkgAvailable ? 'success' : 'danger'}>
                            {isPkgAvailable
                              ? `${pkg.availability?.availableQuantity ?? 1} pack(s) ready`
                              : 'Unavailable'}
                          </Badge>
                        </div>

                        <p className="text-xs text-zinc-600">{pkg.description}</p>

                        <div className="rounded-xl border border-border-subtle bg-surface-canvas p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                            Included Equipment Bundle
                          </p>
                          <ul className="mt-1.5 space-y-1 text-xs text-brand-ink">
                            {pkg.items.map((item) => (
                              <li key={item.equipmentId} className="flex justify-between gap-2">
                                <span className="truncate">{item.name}</span>
                                <span className="shrink-0 font-semibold">
                                  × {item.quantity} {item.unitLabel}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-border-subtle pt-3">
                        <div>
                          <p className="tabular-nums-money text-lg font-extrabold text-brand-ink">
                            {formatPaiseToINR(pkg.packageDailyRatePaise)}
                            <span className="font-sans text-xs font-normal text-zinc-500">
                              /day
                            </span>
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            Install {formatPaiseToINR(pkg.installationChargePaise)} • Deposit{' '}
                            {formatPaiseToINR(pkg.securityDepositPaise)}
                          </p>
                        </div>

                        <Button
                          size="sm"
                          disabled={!isPkgAvailable}
                          onClick={() => handleAddPackage(pkg)}
                        >
                          {isPkgAvailable ? 'Add Package' : 'Unavailable'}
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Sticky Cart Summary on Desktop */}
        {hasCartForVendor && (
          <aside className="hidden lg:block">
            <Card className="sticky top-24 space-y-4 p-5">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
                  <ShoppingCart className="h-4 w-4 text-brand-primary" />
                  Your Event Cart
                </h2>
                <Badge tone="warning">Estimate</Badge>
              </div>

              <ul className="space-y-2.5 text-xs">
                {cartItems.map((ci) => (
                  <li
                    key={`${ci.itemType}-${ci.sourceId}`}
                    className="flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-brand-ink">{ci.name}</p>
                      <p className="text-zinc-500">
                        Qty {ci.quantity} × {cartEstimate.rentalDays}d
                      </p>
                    </div>
                    <span className="tabular-nums-money shrink-0 font-semibold text-brand-ink">
                      {formatPaiseToINR(ci.dailyRatePaise * ci.quantity * cartEstimate.rentalDays)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="space-y-1.5 border-t border-border-subtle pt-3 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Est. Grand Total</span>
                  <span className="tabular-nums-money font-bold text-brand-ink">
                    {formatPaiseToINR(cartEstimate.estimatedGrandTotalPaise)}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Includes refundable deposit of{' '}
                  {formatPaiseToINR(cartEstimate.estimatedDepositPaise)}.
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <Link to="/checkout" className="block">
                  <Button className="w-full">
                    Checkout Now
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/cart" className="block">
                  <Button variant="outline" size="sm" className="w-full">
                    Edit Draft Cart
                  </Button>
                </Link>
              </div>
            </Card>
          </aside>
        )}
      </div>

      <SwitchVendorModal
        open={Boolean(pendingSwitch)}
        existingVendorName={pendingSwitch?.existingVendorName || ''}
        newVendorName={pendingSwitch?.newVendorName || ''}
        onCancel={() => setPendingSwitch(null)}
        onConfirmReplace={() => {
          if (pendingSwitch) {
            replaceCartWithItem(pendingSwitch.vendor, pendingSwitch.item, {
              startDate: eventStartDate,
              endDate: eventEndDate,
            });
            pushToast({
              variant: 'success',
              title: 'Cart replaced',
              description: `Added ${pendingSwitch.item.name} from ${pendingSwitch.newVendorName}.`,
            });
            setPendingSwitch(null);
          }
        }}
      />

      <Modal
        open={quoteModalOpen}
        onClose={() => setQuoteModalOpen(false)}
        title="Request Custom Quotation"
        description={`Send an itemized quote request to ${vendor.businessName} (${eventStartDate} to ${eventEndDate})`}
      >
        {user?.role !== 'CUSTOMER' ? (
          <div className="space-y-4 text-sm text-zinc-600">
            <p>
              Please sign in with a Customer account to submit custom quotation requests and track
              vendor revisions.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setQuoteModalOpen(false)}>
                Close
              </Button>
              <Link to="/login">
                <Button>Customer Sign In</Button>
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              quoteMutation.mutate();
            }}
            className="space-y-3.5 text-sm"
          >
            {cartVendor?._id === vendor._id && cartItems.length > 0 ? (
              <div className="rounded-xl bg-zinc-50 p-3 text-xs text-zinc-700">
                Includes <strong>{cartItems.length}</strong> item(s) currently in your draft cart
                for {vendor.businessName}.
              </div>
            ) : equipment.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
                <Select
                  label="Equipment Item"
                  value={quoteSelectedEquipmentId || equipment[0]?._id || ''}
                  onChange={(e) => setQuoteSelectedEquipmentId(e.target.value)}
                >
                  {equipment.map((eq) => (
                    <option key={eq._id} value={eq._id}>
                      {eq.name} ({formatPaiseToINR(eq.dailyRatePaise)}/day)
                    </option>
                  ))}
                </Select>
                <Input
                  label="Qty"
                  type="number"
                  min={1}
                  value={quoteSelectedQty}
                  onChange={(e) => setQuoteSelectedQty(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>
            ) : (
              <p className="text-xs text-amber-700">
                No active equipment available on this storefront for quoting.
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Event Type"
                value={quoteEventType}
                onChange={(e) => setQuoteEventType(e.target.value)}
                required
              />
              <Input
                label="Contact Phone"
                value={quotePhone}
                onChange={(e) => setQuotePhone(e.target.value)}
                required
              />
            </div>

            <Input
              label="Venue Address"
              value={quoteVenueAddress}
              onChange={(e) => setQuoteVenueAddress(e.target.value)}
              required
            />

            <Textarea
              label="Custom Requirements / Setup Notes"
              rows={2}
              value={quoteNotes}
              onChange={(e) => setQuoteNotes(e.target.value)}
              placeholder="Stage dimensions, early setup request, negotiated bulk rate..."
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setQuoteModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  equipment.length === 0 &&
                  !(cartVendor?._id === vendor._id && cartItems.length > 0)
                }
                isLoading={quoteMutation.isPending}
              >
                Submit Quote Request
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
