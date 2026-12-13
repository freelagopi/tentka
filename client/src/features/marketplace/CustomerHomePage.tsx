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
import { useLocationStore } from '@/stores/useLocationStore';
import { EquipmentImage } from './components/EquipmentImage';
import { LocationPickerModal } from './components/LocationPickerModal';
import { VendorDiscoveryCard } from './components/VendorDiscoveryCard';
import { fetchCategories, fetchFeaturedMarketplace, fetchNearbyVendors } from './marketplaceApi';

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
    title: 'Admin-Verified Vendors',
    description:
      'Only Super Admin approved tent houses with submitted KYC appear in public discovery.',
  },
  {
    icon: Truck,
    title: 'Buffer-Safe Calendars',
    description:
      'Every reservation blocks prep and pickup days in the vendor timezone to prevent clashes.',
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
  const navigate = useNavigate();
  const [locationModalOpen, setLocationModalOpen] = useState(false);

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

  return (
    <div className="space-y-12 pb-10">
      {/* Premium Hero Section */}
      <section className="overflow-hidden rounded-3xl border border-border-subtle bg-surface-card shadow-xs">
        <div className="grid gap-8 p-6 sm:p-9 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div className="space-y-4">
            <Badge tone="teal">
              <BadgeCheck className="h-3.5 w-3.5" />
              Verified Event Infrastructure • Asia/Kolkata
            </Badge>

            <h1 className="text-3xl font-extrabold tracking-tight text-brand-ink sm:text-4xl lg:text-[2.6rem] lg:leading-[1.15]">
              Everything you need for your event. Book nearby tent houses in minutes.
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-zinc-600 sm:text-base">
              Discover verified shops serving{' '}
              <span className="font-semibold text-brand-ink">
                {locality}, {city}
              </span>{' '}
              for{' '}
              <span className="font-semibold text-brand-ink">
                {eventStartDate} to {eventEndDate}
              </span>
              . Compare live date-checked inventory, setup buffers, and transparent INR rates.
            </p>

            {/* Quick Hero Search & Date Strip */}
            <form
              onSubmit={handleHeroSearch}
              className="mt-2 grid gap-2.5 rounded-2xl border border-border-subtle bg-surface-canvas p-2.5 sm:grid-cols-[1fr_auto_auto]"
            >
              <div className="flex items-center gap-2 rounded-xl bg-surface-card px-3 py-2">
                <Search className="h-4 w-4 shrink-0 text-zinc-400" />
                <input
                  type="text"
                  aria-label="Search tents, chairs, catering or vendor"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search German tents, banquet chairs, biryani handis..."
                  className="w-full bg-transparent text-xs text-brand-ink placeholder:text-zinc-400 focus:outline-none sm:text-sm"
                />
              </div>

              <div className="flex items-center gap-1.5 rounded-xl bg-surface-card px-3 py-2 text-xs">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-brand-primary" />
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
                  className="bg-transparent font-medium text-brand-ink focus:outline-none"
                />
                <span className="text-zinc-400">–</span>
                <input
                  type="date"
                  aria-label="Hero event end date"
                  min={eventStartDate}
                  value={eventEndDate}
                  onChange={(e) => setDates(eventStartDate, e.target.value)}
                  className="bg-transparent font-medium text-brand-ink focus:outline-none"
                />
              </div>

              <Button type="submit" className="w-full sm:w-auto">
                Search Rentals
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link to="/search">
                <Button variant="outline" size="sm">
                  Explore Nearby Rentals
                </Button>
              </Link>
              <Button variant="outline" size="sm" onClick={() => setLocationModalOpen(true)}>
                <MapPin className="h-4 w-4 text-brand-primary" />
                {locality}, {city}
              </Button>
              {status !== 'authenticated' ? (
                <Link to="/register/vendor">
                  <Button variant="ghost" size="sm">
                    Partner as a Vendor
                  </Button>
                </Link>
              ) : user?.role === 'VENDOR' ? (
                <Link to="/vendor">
                  <Button variant="ghost" size="sm">
                    Go to Vendor Hub
                  </Button>
                </Link>
              ) : null}
            </div>
          </div>

          {/* Curated Visual & Live Marketplace Snapshot */}
          <div className="space-y-3 rounded-2xl border border-border-subtle bg-brand-primary-soft/45 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-primary">
                Live Venue Coverage
              </span>
              <Badge tone="teal">{city}</Badge>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Card className="bg-surface-card p-4">
                <p className="text-xs font-medium text-zinc-500">Approved Nearby</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-brand-ink">
                  {nearbyQuery.isLoading ? '…' : (nearbyQuery.data?.meta.total ?? 0)}
                </p>
                <p className="text-[11px] text-zinc-500">Delivering to your pin</p>
              </Card>
              <Card className="bg-surface-card p-4">
                <p className="text-xs font-medium text-zinc-500">Equipment Categories</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-brand-primary">
                  {categoriesQuery.isLoading ? '…' : (categoriesQuery.data?.length ?? 0)}
                </p>
                <p className="text-[11px] text-zinc-500">Tents, Seating, Power &amp; AV</p>
              </Card>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-[11px] font-medium text-zinc-700">
              <div className="rounded-xl border border-border-subtle bg-surface-card px-2 py-2.5">
                <Tent className="mx-auto mb-1 h-4 w-4 text-brand-primary" />
                Pandals &amp; Stages
              </div>
              <div className="rounded-xl border border-border-subtle bg-surface-card px-2 py-2.5">
                <Utensils className="mx-auto mb-1 h-4 w-4 text-brand-secondary" />
                Catering Gear
              </div>
              <div className="rounded-xl border border-border-subtle bg-surface-card px-2 py-2.5">
                <LampCeiling className="mx-auto mb-1 h-4 w-4 text-brand-accent" />
                Lights &amp; Sound
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Horizontal Equipment Category Ribbon */}
      <section aria-labelledby="categories-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="categories-heading" className="text-lg font-bold text-brand-ink sm:text-xl">
              Browse by Equipment Category
            </h2>
            <p className="text-xs text-zinc-500">
              Jump straight to verified partners stocking your required gear.
            </p>
          </div>
          <Link to="/search" className="text-xs font-semibold text-brand-primary hover:underline">
            All Filters →
          </Link>
        </div>

        {categoriesQuery.isLoading ? (
          <div className="flex gap-3 overflow-x-auto pb-2">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Skeleton key={idx} className="h-24 w-32 shrink-0 rounded-2xl" />
            ))}
          </div>
        ) : categoriesQuery.isError ? (
          <ErrorState
            title="Could not load categories"
            onRetry={() => void categoriesQuery.refetch()}
          />
        ) : categoriesQuery.data && categoriesQuery.data.length > 0 ? (
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
            {categoriesQuery.data.map((cat) => {
              const Icon = CATEGORY_ICON_MAP[cat.iconName] || Tent;
              return (
                <button
                  key={cat._id}
                  type="button"
                  onClick={() => navigate(`/search?categoryId=${cat._id}`)}
                  className="group flex w-34 shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface-card p-4 text-center shadow-2xs transition-all hover:border-brand-primary hover:bg-brand-primary-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary cursor-pointer"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary transition-transform group-hover:scale-105">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="line-clamp-1 text-xs font-semibold text-brand-ink">
                    {cat.name}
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
              Approved Tent Houses Near {locality}
            </h2>
            <p className="text-xs text-zinc-500">
              Filtered strictly to approved vendors whose delivery radius covers your event venue.
            </p>
          </div>
          <Link to="/search">
            <Button variant="outline" size="sm">
              Explore &amp; Filter All
            </Button>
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
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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

      {/* Featured Event Packages */}
      {featuredQuery.data && featuredQuery.data.featuredPackages.length > 0 && (
        <section aria-labelledby="featured-packages-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="featured-packages-heading"
                className="text-lg font-bold text-brand-ink sm:text-xl"
              >
                Curated Event Packages
              </h2>
              <p className="text-xs text-zinc-500">
                Complete wedding, sangeet, and corporate setups bundled by verified vendors.
              </p>
            </div>
            <Link to="/search" className="text-xs font-semibold text-brand-primary hover:underline">
              Browse Vendors →
            </Link>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {featuredQuery.data.featuredPackages.map((pkg) => (
              <Link
                key={pkg._id}
                to={pkg.vendor ? `/vendors/${pkg.vendor.slug}#packages` : '/search'}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-card shadow-2xs transition-all hover:border-brand-primary/50 hover:shadow-sm"
              >
                <div className="relative aspect-[16/9] overflow-hidden bg-zinc-100">
                  <EquipmentImage src={pkg.imageUrl} alt={pkg.name} className="h-full w-full" />
                  <Badge tone="primary" className="absolute left-3 top-3 bg-white/95">
                    <Package className="h-3 w-3" />
                    {pkg.eventType} • {pkg.guestCapacity} Guests
                  </Badge>
                </div>
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-brand-ink group-hover:text-brand-primary">
                      {pkg.name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-600">
                      {pkg.description}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-xs">
                    <span className="tabular-nums-money font-bold text-brand-ink">
                      {formatPaiseToINR(pkg.packageDailyRatePaise)}
                      <span className="font-sans font-normal text-zinc-500">/day</span>
                    </span>
                    <span className="truncate font-medium text-zinc-500">
                      {pkg.vendor?.businessName}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Featured Rental Equipment */}
      {featuredQuery.data && featuredQuery.data.featuredEquipment.length > 0 && (
        <section aria-labelledby="featured-equipment-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="featured-equipment-heading"
                className="text-lg font-bold text-brand-ink sm:text-xl"
              >
                Popular Rental Equipment
              </h2>
              <p className="text-xs text-zinc-500">
                Individual items checked against your selected dates and vendor buffer policies.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featuredQuery.data.featuredEquipment.map((item) => (
              <Link
                key={item._id}
                to={item.vendor ? `/vendors/${item.vendor.slug}` : '/search'}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-card shadow-2xs transition-all hover:border-brand-primary/50 hover:shadow-sm"
              >
                <div className="aspect-[4/3] overflow-hidden bg-zinc-100">
                  <EquipmentImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                </div>
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-brand-primary">
                      {item.categoryName}
                    </span>
                    <h3 className="mt-0.5 line-clamp-2 text-sm font-bold text-brand-ink group-hover:text-brand-primary">
                      {item.name}
                    </h3>
                    <p className="mt-1 truncate text-xs text-zinc-500">
                      {item.vendor?.businessName}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-border-subtle pt-2.5 text-xs">
                    <span className="tabular-nums-money font-bold text-brand-ink">
                      {formatPaiseToINR(item.dailyRatePaise)}
                      <span className="font-sans font-normal text-zinc-500">/{item.unitLabel}</span>
                    </span>
                    <Badge
                      tone={
                        item.availableQuantityForDates >= item.minOrderQuantity
                          ? 'success'
                          : 'danger'
                      }
                    >
                      {item.availableQuantityForDates} left
                    </Badge>
                  </div>
                </div>
              </Link>
            ))}
          </div>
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

      <LocationPickerModal open={locationModalOpen} onClose={() => setLocationModalOpen(false)} />
    </div>
  );
}
