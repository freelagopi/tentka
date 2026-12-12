import { useQuery } from '@tanstack/react-query';
import {
  Armchair,
  ArrowRight,
  BadgeCheck,
  Fan,
  Flame,
  Flower2,
  Grid,
  LampCeiling,
  Layers,
  MapPin,
  Mic2,
  Package,
  Sparkles,
  Tent,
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
import { Skeleton } from '@/components/ui/Skeleton';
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

export function CustomerHomePage() {
  const { city, locality, lat, lng, eventStartDate, eventEndDate } = useLocationStore();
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

  return (
    <div className="space-y-10 pb-8">
      {/* Zomato-Inspired Discovery Hero */}
      <section className="rounded-3xl border border-border-subtle bg-surface-card p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <Badge tone="teal">
              <BadgeCheck className="h-3.5 w-3.5" />
              Verified Event Infrastructure • Asia/Kolkata
            </Badge>
            <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink sm:text-4xl">
              Everything you need for your event. Book nearby tent houses in minutes.
            </h1>
            <p className="text-sm leading-relaxed text-zinc-600 sm:text-base">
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
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/search">
                <Button>
                  Explore Nearby Rentals
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Button variant="outline" onClick={() => setLocationModalOpen(true)}>
                <MapPin className="h-4 w-4 text-brand-primary" />
                {locality}, {city}
              </Button>
              {status !== 'authenticated' ? (
                <Link to="/register/vendor">
                  <Button variant="ghost">Partner as a Vendor</Button>
                </Link>
              ) : user?.role === 'VENDOR' ? (
                <Link to="/vendor">
                  <Button variant="ghost">Go to Vendor Hub</Button>
                </Link>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <Card className="bg-surface-canvas p-4">
              <p className="text-xs font-medium text-zinc-500">Approved Nearby</p>
              <p className="mt-1 text-2xl font-extrabold text-brand-ink">
                {nearbyQuery.isLoading ? '…' : (nearbyQuery.data?.meta.total ?? 0)}
              </p>
              <p className="text-[11px] text-zinc-500">Delivering to your pin</p>
            </Card>
            <Card className="bg-surface-canvas p-4">
              <p className="text-xs font-medium text-zinc-500">Categories</p>
              <p className="mt-1 text-2xl font-extrabold text-brand-primary">
                {categoriesQuery.isLoading ? '…' : (categoriesQuery.data?.length ?? 0)}
              </p>
              <p className="text-[11px] text-zinc-500">Tents, Seating, Power &amp; AV</p>
            </Card>
          </div>
        </div>
      </section>

      {/* Horizontal Equipment Category Ribbon */}
      <section aria-labelledby="categories-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="categories-heading" className="text-lg font-bold text-brand-ink sm:text-xl">
            Browse by Equipment Category
          </h2>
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
          <div className="flex gap-3 overflow-x-auto pb-2">
            {categoriesQuery.data.map((cat) => {
              const Icon = CATEGORY_ICON_MAP[cat.iconName] || Tent;
              return (
                <button
                  key={cat._id}
                  type="button"
                  onClick={() => navigate(`/search?categoryId=${cat._id}`)}
                  className="flex w-32 shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface-card p-3.5 text-center transition-colors hover:border-brand-primary hover:bg-brand-primary-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary cursor-pointer"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary">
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
            description="Run development seed or configure categories from Super Admin."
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
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-2xl border border-border-subtle bg-white p-4"
              >
                <Skeleton className="aspect-[16/10] w-full" />
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-full" />
              </div>
            ))}
          </div>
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
            description="Try selecting a Bengaluru hub preset or clearing date/radius restrictions in Search."
            actionLabel="Change Event Location"
            onAction={() => setLocationModalOpen(true)}
          />
        )}
      </section>

      {/* Featured Event Packages */}
      {featuredQuery.data && featuredQuery.data.featuredPackages.length > 0 && (
        <section aria-labelledby="featured-packages-heading" className="space-y-4">
          <div className="flex items-center justify-between">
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
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            {featuredQuery.data.featuredPackages.map((pkg) => (
              <Link
                key={pkg._id}
                to={pkg.vendor ? `/vendors/${pkg.vendor.slug}#packages` : '/search'}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-card transition-colors hover:border-brand-primary/50"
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
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-600">{pkg.description}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-xs">
                    <span className="tabular-nums-money font-bold text-brand-ink">
                      {formatPaiseToINR(pkg.packageDailyRatePaise)}
                      <span className="font-sans font-normal text-zinc-500">/day</span>
                    </span>
                    <span className="text-zinc-500">{pkg.vendor?.businessName}</span>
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
          <h2
            id="featured-equipment-heading"
            className="text-lg font-bold text-brand-ink sm:text-xl"
          >
            Popular Rental Equipment
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featuredQuery.data.featuredEquipment.map((item) => (
              <Link
                key={item._id}
                to={item.vendor ? `/vendors/${item.vendor.slug}` : '/search'}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-card transition-colors hover:border-brand-primary/50"
              >
                <div className="aspect-[4/3] overflow-hidden bg-zinc-100">
                  <EquipmentImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                </div>
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <span className="text-[11px] font-medium text-brand-primary">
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

      <LocationPickerModal open={locationModalOpen} onClose={() => setLocationModalOpen(false)} />
    </div>
  );
}
