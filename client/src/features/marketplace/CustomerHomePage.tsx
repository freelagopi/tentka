import { useQuery } from '@tanstack/react-query';
import {
  Armchair,
  ArrowRight,
  BadgeCheck,
  Calendar,
  CalendarCheck2,
  ClipboardCheck,
  Fan,
  FileSpreadsheet,
  Flame,
  Flower2,
  Grid,
  LampCeiling,
  Layers,
  Lock,
  MapPin,
  Mic2,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tent,
  Truck,
  Utensils,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton, SkeletonCardGrid } from '@/components/ui/Skeleton';
import { formatPaiseToINR } from '@/lib/format';
import { useAuthStore } from '@/stores/useAuthStore';
import { CartItem, CartVendorInfo, useCartStore } from '@/stores/useCartStore';
import { useLocationStore } from '@/stores/useLocationStore';
import { useToastStore } from '@/stores/useToastStore';
import { EquipmentImage } from './components/EquipmentImage';
import { LocationPickerModal } from './components/LocationPickerModal';
import { SwitchVendorModal } from './components/SwitchVendorModal';
import { VendorDiscoveryCard } from './components/VendorDiscoveryCard';
import {
  FeaturedEquipmentItem,
  fetchCategories,
  fetchFeaturedMarketplace,
  fetchNearbyVendors,
} from './marketplaceApi';

const CATEGORY_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Tent,
  Sparkles,
  Armchair,
  Utensils,
  Layers,
  Flower2,
  LampCeiling,
  Mic2,
  Grid,
  Fan,
  Zap,
  Flame,
};

const CATEGORY_PASTELS = [
  'bg-orange-50/90 border-orange-100',
  'bg-sky-50/90 border-sky-100',
  'bg-violet-50/90 border-violet-100',
  'bg-amber-50/90 border-amber-100',
  'bg-rose-50/90 border-rose-100',
  'bg-emerald-50/90 border-emerald-100',
  'bg-teal-50/90 border-teal-100',
  'bg-yellow-50/90 border-yellow-100',
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    icon: MapPin,
    title: 'Set Venue & Event Dates',
    description:
      'Pick your city, locality or GPS pin and event dates so TentKart filters strictly to partners delivering to your area.',
  },
  {
    step: '02',
    icon: CalendarCheck2,
    title: 'Compare Live Date Stock',
    description:
      'Inspect real inventory counts with setup and pickup buffers already subtracted—no fake availability.',
  },
  {
    step: '03',
    icon: Lock,
    title: 'Lock 15m Hold or Request Quote',
    description:
      'Reserve items atomically during checkout or ask the vendor for bulk event pricing on custom setups.',
  },
  {
    step: '04',
    icon: ClipboardCheck,
    title: 'Track Setup & Deposit Ledger',
    description:
      'Follow immutable price snapshots, refundable deposits, and fulfillment updates in your booking timeline.',
  },
];

const TRUST_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Approved Vendors Only',
    description:
      'Only Super Admin approved tent houses with verified KYC appear in public marketplace discovery.',
  },
  {
    icon: Truck,
    title: 'Buffer-Safe Calendars',
    description:
      'Every reservation blocks setup and pickup days in the vendor timezone to prevent clashes.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Immutable Price Snapshots',
    description:
      'Quoted rates, distance delivery estimates, and security deposits stay locked once booked.',
  },
];

export function CustomerHomePage() {
  const {
    city,
    locality,
    lat,
    lng,
    eventStartDate,
    eventEndDate,
    searchQuery,
    setDates,
    setSearchQuery,
  } = useLocationStore();
  const { status, user } = useAuthStore();
  const { attemptAddItem, replaceCartWithItem } = useCartStore();
  const pushToast = useToastStore((s) => s.pushToast);
  const navigate = useNavigate();
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState<{
    vendor: CartVendorInfo;
    item: CartItem;
    existingVendorName: string;
    newVendorName: string;
  } | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['marketplace-categories'],
    queryFn: fetchCategories,
  });

  const nearbyQuery = useQuery({
    queryKey: ['nearby-vendors-home', lat, lng, city, eventStartDate, eventEndDate],
    queryFn: () =>
      fetchNearbyVendors({
        lat,
        lng,
        city,
        startDate: eventStartDate,
        endDate: eventEndDate,
        limit: 6,
      }),
  });

  const featuredQuery = useQuery({
    queryKey: ['featured-marketplace', lat, lng, eventStartDate, eventEndDate],
    queryFn: () =>
      fetchFeaturedMarketplace({
        lat,
        lng,
        startDate: eventStartDate,
        endDate: eventEndDate,
      }),
  });

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(
      searchQuery.trim() ? `/search?q=${encodeURIComponent(searchQuery.trim())}` : '/search',
    );
  };

  const handleQuickAddEquipment = (item: FeaturedEquipmentItem) => {
    if (!item.vendor) {
      navigate('/search');
      return;
    }

    const nearbyMatch = nearbyQuery.data?.items.find((v) => v._id === item.vendor?._id);
    const vendorMeta: CartVendorInfo = {
      _id: item.vendor._id,
      businessName: item.vendor.businessName,
      slug: item.vendor.slug,
      city: item.vendor.city,
      advancePaymentPercent: nearbyMatch?.advancePaymentPercent ?? 30,
      baseDeliveryFeePaise: 0,
      defaultInstallationFeePaise: 0,
    };

    const cartItem: CartItem = {
      itemType: 'EQUIPMENT',
      sourceId: item._id,
      name: item.name,
      imageUrl: item.imageUrl,
      unitLabel: item.unitLabel,
      dailyRatePaise: item.dailyRatePaise,
      installationChargePaise: 0,
      securityDepositPaise: 0,
      quantity: item.minOrderQuantity,
      minOrderQuantity: item.minOrderQuantity,
      maxKnownAvailable: item.availableQuantityForDates,
    };

    const outcome = attemptAddItem(vendorMeta, cartItem, {
      startDate: eventStartDate,
      endDate: eventEndDate,
    });

    if (outcome.status === 'VENDOR_CONFLICT') {
      setPendingSwitch({
        vendor: vendorMeta,
        item: cartItem,
        existingVendorName: outcome.existingVendorName,
        newVendorName: outcome.newVendorName,
      });
    } else if (outcome.status === 'VALIDATION_ERROR') {
      pushToast({ variant: 'warning', title: 'Cannot add item', description: outcome.message });
    } else {
      pushToast({ variant: 'success', title: 'Added to Cart', description: outcome.message });
    }
  };

  return (
    <div className="space-y-10 pb-10">
      {/* Illustrated Pavilion Hero Banner + Floating Search Bar */}
      <section className="relative">
        <div className="relative overflow-hidden rounded-3xl border border-border-subtle bg-surface-warm shadow-xs">
          {/* Right-aligned Pavilion Artwork */}
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] lg:block">
            <img
              src="/images/hero-pavilion.jpg"
              alt=""
              className="h-full w-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#FDF8F2] via-[#FDF8F2]/80 to-transparent" />
          </div>

          <div className="relative z-10 max-w-2xl space-y-4 p-6 pb-12 sm:p-10 sm:pb-14">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-brand-primary">
              TENTKART
            </span>

            <h1 className="text-3xl font-extrabold tracking-tight text-brand-ink sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
              Rent Event Infrastructure for Memorable Occasions
            </h1>

            <p className="text-sm leading-relaxed text-zinc-600 sm:text-base">
              Everything you need for your event — tents, seating, staging, décor and more from
              verified vendors near{' '}
              <span className="font-semibold text-brand-ink">
                {locality}, {city}
              </span>
              .
            </p>

            {/* Trust Micro-Chips */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge tone="success" className="bg-white/95">
                <BadgeCheck className="h-3.5 w-3.5" />
                APPROVED VENDORS
              </Badge>
              <Badge tone="teal" className="bg-white/95">
                <ShieldCheck className="h-3.5 w-3.5" />
                KYC VERIFIED
              </Badge>
              <Badge tone="warning" className="bg-white/95">
                <Zap className="h-3.5 w-3.5" />
                LIVE DATE BUFFERS
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Link to="/search">
                <Button size="sm">
                  Explore Nearby Rentals
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              {status !== 'authenticated' ? (
                <Link to="/register/vendor">
                  <Button variant="outline" size="sm" className="bg-white/90">
                    Partner as a Vendor
                  </Button>
                </Link>
              ) : user?.role === 'VENDOR' ? (
                <Link to="/vendor">
                  <Button variant="outline" size="sm" className="bg-white/90">
                    Go to Vendor Hub
                  </Button>
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        {/* Floating Integrated Search Strip */}
        <form
          onSubmit={handleHeroSearch}
          className="relative z-20 mx-3 -mt-7 grid gap-2.5 rounded-2xl border border-border-subtle bg-surface-card p-3 shadow-lg sm:mx-6 lg:grid-cols-[1.1fr_1.1fr_1.4fr_auto] lg:items-center"
        >
          <button
            type="button"
            onClick={() => setLocationModalOpen(true)}
            className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface-canvas px-3.5 py-2.5 text-left transition-colors hover:border-brand-primary cursor-pointer"
          >
            <MapPin className="h-4 w-4 shrink-0 text-brand-primary" />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Location
              </p>
              <p className="truncate text-xs font-bold text-brand-ink">
                {locality}, {city}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 rounded-xl border border-border-subtle bg-surface-canvas px-3 py-2">
            <Calendar className="h-4 w-4 shrink-0 text-brand-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Event Dates
              </p>
              <div className="flex items-center gap-1 text-xs font-semibold text-brand-ink">
                <input
                  type="date"
                  aria-label="Hero event start date"
                  value={eventStartDate}
                  onChange={(e) =>
                    setDates(
                      e.target.value,
                      eventEndDate < e.target.value ? e.target.value : eventEndDate,
                    )
                  }
                  className="w-full min-w-0 bg-transparent focus:outline-none"
                />
                <span className="text-zinc-400">–</span>
                <input
                  type="date"
                  aria-label="Hero event end date"
                  min={eventStartDate}
                  value={eventEndDate}
                  onChange={(e) => setDates(eventStartDate, e.target.value)}
                  className="w-full min-w-0 bg-transparent focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface-canvas px-3.5 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-zinc-400" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                What are you looking for?
              </p>
              <input
                type="text"
                aria-label="Search tents, chairs, catering or vendor"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tents, chairs, tables, lighting, etc."
                className="w-full bg-transparent text-xs font-medium text-brand-ink placeholder:text-zinc-400 focus:outline-none"
              />
            </div>
          </div>

          <Button type="submit" size="lg" className="w-full lg:w-auto">
            <Search className="h-4 w-4" />
            Search Equipment
          </Button>
        </form>
      </section>

      {/* Pastel Equipment Category Strip */}
      <section aria-labelledby="categories-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="categories-heading" className="text-lg font-bold text-brand-ink sm:text-xl">
              Browse by Equipment Category
            </h2>
            <p className="text-xs text-zinc-500">
              Explore {categoriesQuery.data?.length ?? 0} verified rental equipment categories
            </p>
          </div>
          <Link to="/search" className="text-xs font-semibold text-brand-primary hover:underline">
            All Filters →
          </Link>
        </div>

        {categoriesQuery.isLoading ? (
          <div className="flex gap-3 overflow-x-auto pb-2">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Skeleton key={idx} className="h-24 w-40 shrink-0 rounded-2xl" />
            ))}
          </div>
        ) : categoriesQuery.isError ? (
          <ErrorState
            title="Could not load categories"
            onRetry={() => void categoriesQuery.refetch()}
          />
        ) : categoriesQuery.data && categoriesQuery.data.length > 0 ? (
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
            {categoriesQuery.data.map((cat, idx) => {
              const Icon = CATEGORY_ICON_MAP[cat.iconName] || Tent;
              const pastelClass = CATEGORY_PASTELS[idx % CATEGORY_PASTELS.length];
              return (
                <button
                  key={cat._id}
                  type="button"
                  onClick={() => navigate(`/search?categoryId=${cat._id}`)}
                  className={`group flex w-44 shrink-0 items-center justify-between gap-2 rounded-2xl border p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-brand-primary/50 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary cursor-pointer ${pastelClass}`}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/90 text-brand-primary shadow-2xs">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <p className="truncate text-xs font-bold text-brand-ink">{cat.name}</p>
                  </div>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-zinc-500 shadow-2xs transition-colors group-hover:bg-brand-primary group-hover:text-white">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No equipment categories configured yet"
            description="Categories configured by Super Admin appear here automatically."
          />
        )}
      </section>

      {/* Nearby Verified Tent Houses */}
      <section aria-labelledby="nearby-vendors-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="nearby-vendors-heading" className="text-lg font-bold text-brand-ink sm:text-xl">
              Nearby Vendors near {locality}
            </h2>
            <p className="text-xs text-zinc-500">
              Trusted approved tent houses delivering within your selected event area
            </p>
          </div>
          <Link to="/search" className="text-xs font-semibold text-brand-primary hover:underline">
            View All Vendors →
          </Link>
        </div>

        {nearbyQuery.isLoading ? (
          <SkeletonCardGrid count={3} />
        ) : nearbyQuery.isError ? (
          <ErrorState
            title="Unable to fetch nearby tent houses"
            onRetry={() => void nearbyQuery.refetch()}
          />
        ) : nearbyQuery.data && nearbyQuery.data.items.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {nearbyQuery.data.items.map((vendor) => (
              <VendorDiscoveryCard key={vendor._id} vendor={vendor} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={`No approved vendors cover ${locality}, ${city} yet`}
            description="Try selecting a nearby hub preset or clearing date/radius restrictions in Search."
            actionLabel="Change Event Location"
            onAction={() => setLocationModalOpen(true)}
          />
        )}
      </section>

      {/* Featured Equipment & Event Packages Dual Showcase */}
      {featuredQuery.data &&
        (featuredQuery.data.featuredEquipment.length > 0 ||
          featuredQuery.data.featuredPackages.length > 0) && (
          <section className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
            {/* Featured Equipment */}
            {featuredQuery.data.featuredEquipment.length > 0 && (
              <div aria-labelledby="featured-equipment-heading" className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2
                      id="featured-equipment-heading"
                      className="text-lg font-bold text-brand-ink sm:text-xl"
                    >
                      Featured Equipment
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Date-checked stock from nearby approved shops
                    </p>
                  </div>
                  <Link
                    to="/search"
                    className="text-xs font-semibold text-brand-primary hover:underline"
                  >
                    Explore All Equipment →
                  </Link>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  {featuredQuery.data.featuredEquipment.slice(0, 4).map((item) => {
                    const isAvail = item.availableQuantityForDates >= item.minOrderQuantity;
                    return (
                      <Card
                        key={item._id}
                        className="group flex flex-col justify-between overflow-hidden p-3 transition-all hover:border-brand-primary/50"
                      >
                        <div>
                          <Link
                            to={item.vendor ? `/vendors/${item.vendor.slug}` : '/search'}
                            className="block aspect-[4/3] overflow-hidden rounded-xl bg-zinc-100"
                          >
                            <EquipmentImage
                              src={item.imageUrl}
                              alt={item.name}
                              fallbackHint={`${item.categoryName} ${item.name}`}
                              className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          </Link>
                          <div className="mt-2.5 space-y-0.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-primary">
                              {item.categoryName}
                            </span>
                            <Link to={item.vendor ? `/vendors/${item.vendor.slug}` : '/search'}>
                              <h3 className="line-clamp-1 text-sm font-bold text-brand-ink hover:text-brand-primary">
                                {item.name}
                              </h3>
                            </Link>
                            <p className="tabular-nums-money text-xs font-extrabold text-brand-ink">
                              {formatPaiseToINR(item.dailyRatePaise)}
                              <span className="font-sans font-normal text-zinc-500">
                                /{item.unitLabel}/day
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-subtle pt-2.5">
                          <Badge tone={isAvail ? 'success' : 'danger'} className="text-[10px]">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isAvail ? 'bg-emerald-600' : 'bg-red-600'
                              }`}
                            />
                            {isAvail ? `${item.availableQuantityForDates} left` : 'Unavailable'}
                          </Badge>

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!isAvail}
                            onClick={() => handleQuickAddEquipment(item)}
                            className="h-7 px-2.5 text-[11px]"
                          >
                            <ShoppingCart className="h-3 w-3" />
                            Add to Cart
                          </Button>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Curated Event Packages */}
            {featuredQuery.data.featuredPackages.length > 0 && (
              <div aria-labelledby="featured-packages-heading" className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2
                      id="featured-packages-heading"
                      className="text-lg font-bold text-brand-ink sm:text-xl"
                    >
                      Event Packages
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Bundled wedding, stage &amp; corporate setups
                    </p>
                  </div>
                  <Link
                    to="/search"
                    className="text-xs font-semibold text-brand-primary hover:underline"
                  >
                    View All Packages →
                  </Link>
                </div>

                <div className="grid gap-3.5">
                  {featuredQuery.data.featuredPackages.slice(0, 3).map((pkg) => (
                    <Link
                      key={pkg._id}
                      to={pkg.vendor ? `/vendors/${pkg.vendor.slug}#packages` : '/search'}
                      className="group flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface-card p-3 transition-all hover:border-brand-primary/50 hover:shadow-xs sm:flex-row sm:items-center"
                    >
                      <div className="h-24 w-full shrink-0 overflow-hidden rounded-xl bg-zinc-100 sm:w-32">
                        <EquipmentImage
                          src={pkg.imageUrl}
                          alt={pkg.name}
                          fallbackHint={`${pkg.eventType} ${pkg.name} wedding pandal`}
                          className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <Badge tone="primary" className="text-[10px]">
                          <Package className="h-3 w-3" />
                          {pkg.eventType} • {pkg.guestCapacity} Guests
                        </Badge>
                        <h3 className="truncate font-display text-sm font-bold text-brand-ink group-hover:text-brand-primary">
                          {pkg.name}
                        </h3>
                        <p className="line-clamp-1 text-xs text-zinc-500">
                          {pkg.vendor?.businessName || 'Verified Partner'}
                        </p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="tabular-nums-money text-xs font-extrabold text-brand-ink">
                            From {formatPaiseToINR(pkg.packageDailyRatePaise)}
                            <span className="font-sans font-normal text-zinc-500">/day</span>
                          </span>
                          <span className="rounded-lg border border-border-subtle px-2.5 py-1 text-[11px] font-semibold text-brand-primary group-hover:bg-brand-primary group-hover:text-white">
                            View Package
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

      {/* How TentKart Works */}
      <section aria-labelledby="how-it-works-heading" className="space-y-4">
        <div>
          <h2 id="how-it-works-heading" className="text-lg font-bold text-brand-ink sm:text-xl">
            How TentKart Works
          </h2>
          <p className="text-xs text-zinc-500">
            Four clear steps from date discovery to verified setup on your event day.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.step} className="space-y-3 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-zinc-400">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-brand-ink">{item.title}</h3>
                <p className="text-xs leading-relaxed text-zinc-600">{item.description}</p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Trust & Service Standards */}
      <section aria-labelledby="trust-heading">
        <Card className="grid gap-5 border-border-subtle bg-surface-card p-6 sm:p-7 lg:grid-cols-3">
          {TRUST_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-brand-secondary">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h3
                    id={pillar === TRUST_PILLARS[0] ? 'trust-heading' : undefined}
                    className="text-sm font-bold text-brand-ink"
                  >
                    {pillar.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-zinc-600">{pillar.description}</p>
                </div>
              </div>
            );
          })}
        </Card>
      </section>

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

      <LocationPickerModal open={locationModalOpen} onClose={() => setLocationModalOpen(false)} />
    </div>
  );
}
