import { useQuery } from '@tanstack/react-query';
import { Filter, MapPin, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { Select } from '@/components/ui/Select';
import { SkeletonCardGrid } from '@/components/ui/Skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useLocationStore } from '@/stores/useLocationStore';
import { LocationPickerModal } from './components/LocationPickerModal';
import { VendorDiscoveryCard } from './components/VendorDiscoveryCard';
import { fetchCategories, fetchNearbyVendors } from './marketplaceApi';

const DISTANCE_OPTIONS = [
  { label: 'Within 5 km', meters: 5000 },
  { label: 'Within 15 km', meters: 15000 },
  { label: 'Within 25 km', meters: 25000 },
  { label: 'Within 50 km', meters: 50000 },
];

export function SearchDiscoveryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { city, locality, lat, lng, eventStartDate, eventEndDate, searchQuery, setSearchQuery } =
    useLocationStore();

  const [categoryId, setCategoryId] = useState(searchParams.get('categoryId') || '');
  const [maxDistanceMeters, setMaxDistanceMeters] = useState<number | undefined>(undefined);
  const [minRating, setMinRating] = useState<number | undefined>(undefined);
  const [minPriceInr, setMinPriceInr] = useState('');
  const [maxPriceInr, setMaxPriceInr] = useState('');
  const [availableOnly, setAvailableOnly] = useState(true);
  const [sort, setSort] = useState<'distance' | 'rating' | 'price_asc' | 'price_desc'>('distance');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);

  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 300);
  const debouncedMinPrice = useDebouncedValue(minPriceInr, 300);
  const debouncedMaxPrice = useDebouncedValue(maxPriceInr, 300);

  useEffect(() => {
    const paramCat = searchParams.get('categoryId') || '';
    setCategoryId(paramCat);
    const paramQ = searchParams.get('q');
    if (paramQ !== null) {
      setSearchQuery(paramQ);
    }
    setPage(1);
  }, [searchParams, setSearchQuery]);

  const categoriesQuery = useQuery({
    queryKey: ['marketplace-categories'],
    queryFn: fetchCategories,
  });

  const minPricePaise =
    debouncedMinPrice.trim() && Number(debouncedMinPrice) >= 0
      ? Math.round(Number(debouncedMinPrice) * 100)
      : undefined;
  const maxPricePaise =
    debouncedMaxPrice.trim() && Number(debouncedMaxPrice) >= 0
      ? Math.round(Number(debouncedMaxPrice) * 100)
      : undefined;

  const discoveryQuery = useQuery({
    queryKey: [
      'search-discovery',
      lat,
      lng,
      city,
      eventStartDate,
      eventEndDate,
      debouncedSearch,
      categoryId,
      minPricePaise,
      maxPricePaise,
      minRating,
      maxDistanceMeters,
      availableOnly,
      sort,
      page,
    ],
    queryFn: () =>
      fetchNearbyVendors({
        lat,
        lng,
        city,
        startDate: eventStartDate,
        endDate: eventEndDate,
        q: debouncedSearch || undefined,
        categoryId: categoryId || undefined,
        minPricePaise,
        maxPricePaise,
        minRating,
        maxDistanceMeters,
        availableOnly,
        sort,
        page,
        limit: 9,
      }),
  });

  const activeCategoryName = categoriesQuery.data?.find((c) => c._id === categoryId)?.name;
  const hasActiveFilters = Boolean(
    debouncedSearch ||
    categoryId ||
    maxDistanceMeters ||
    minRating ||
    minPriceInr ||
    maxPriceInr ||
    !availableOnly,
  );

  const resetFilters = () => {
    setCategoryId('');
    setMaxDistanceMeters(undefined);
    setMinRating(undefined);
    setMinPriceInr('');
    setMaxPriceInr('');
    setAvailableOnly(true);
    setSearchQuery('');
    setSearchParams({});
    setPage(1);
  };

  const filterPanelContent = (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-brand-ink">
          <Filter className="h-4 w-4 text-brand-primary" />
          Filters
        </h2>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          Reset all
        </button>
      </div>

      {/* Keyword Search inside Filter Sidebar */}
      <Input
        label="Search Shop or Gear"
        leftIcon={<Search className="h-3.5 w-3.5" />}
        placeholder="e.g. Pandal, Generator..."
        value={searchQuery}
        onChange={(e) => {
          setSearchQuery(e.target.value);
          setPage(1);
        }}
      />

      {/* Category Select */}
      <Select
        id="filter-category"
        label="Equipment Category"
        value={categoryId}
        onChange={(e) => {
          setCategoryId(e.target.value);
          setPage(1);
        }}
      >
        <option value="">All Categories</option>
        {categoriesQuery.data?.map((c) => (
          <option key={c._id} value={c._id}>
            {c.name}
          </option>
        ))}
      </Select>

      {/* Distance */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-700">Max Distance from Venue</p>
        <div className="grid grid-cols-2 gap-2">
          {DISTANCE_OPTIONS.map((opt) => (
            <button
              key={opt.meters}
              type="button"
              onClick={() => {
                setMaxDistanceMeters((prev) => (prev === opt.meters ? undefined : opt.meters));
                setPage(1);
              }}
              className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                maxDistanceMeters === opt.meters
                  ? 'border-brand-primary bg-brand-primary-soft text-brand-primary'
                  : 'border-border-subtle bg-surface-card text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Price Range */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-700">Daily Equipment Rate (₹)</p>
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="number"
            min={0}
            aria-label="Minimum price per day in INR"
            placeholder="Min ₹"
            value={minPriceInr}
            onChange={(e) => {
              setMinPriceInr(e.target.value);
              setPage(1);
            }}
          />
          <Input
            type="number"
            min={0}
            aria-label="Maximum price per day in INR"
            placeholder="Max ₹"
            value={maxPriceInr}
            onChange={(e) => {
              setMaxPriceInr(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* Rating */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-700">Minimum Vendor Rating</p>
        <div className="flex flex-wrap gap-2">
          {[3.5, 4.0, 4.5].map((rating) => (
            <button
              key={rating}
              type="button"
              onClick={() => {
                setMinRating((prev) => (prev === rating ? undefined : rating));
                setPage(1);
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                minRating === rating
                  ? 'border-brand-secondary bg-teal-50 text-brand-secondary'
                  : 'border-border-subtle bg-surface-card text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              ★ {rating}+
            </button>
          ))}
        </div>
      </div>

      {/* Live Availability Toggle */}
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-canvas p-3 cursor-pointer">
        <div>
          <p className="text-xs font-semibold text-brand-ink">Available for Selected Dates</p>
          <p className="text-[11px] text-zinc-500">
            {eventStartDate} – {eventEndDate}
          </p>
        </div>
        <input
          type="checkbox"
          checked={availableOnly}
          onChange={(e) => {
            setAvailableOnly(e.target.checked);
            setPage(1);
          }}
          className="h-4 w-4 accent-brand-primary"
        />
      </label>
    </div>
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Top Bar */}
      <div className="flex flex-col justify-between gap-4 border-b border-border-subtle pb-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-brand-ink">Discover Nearby Tent Houses</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <button
              type="button"
              onClick={() => setLocationModalOpen(true)}
              className="inline-flex items-center gap-1 font-semibold text-brand-primary hover:underline cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5" />
              {locality}, {city}
            </button>
            <span>•</span>
            <span>
              Dates: {eventStartDate} to {eventEndDate}
            </span>
            {discoveryQuery.data && (
              <>
                <span>•</span>
                <Badge tone="teal">{discoveryQuery.data.meta.total} Approved Vendors</Badge>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="lg:hidden"
            onClick={() => setMobileFiltersOpen(true)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
          </Button>

          <select
            aria-label="Sort discovery results"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border-subtle bg-surface-card px-3 text-xs font-medium text-brand-ink focus:border-brand-primary focus:outline-none"
          >
            <option value="distance">Sort: Nearest First</option>
            <option value="rating">Sort: Top Rated</option>
            <option value="price_asc">Sort: Price Low to High</option>
            <option value="price_desc">Sort: Price High to Low</option>
          </select>
        </div>
      </div>

      {/* Active Filter Chips */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-zinc-500">Active filters:</span>
          {debouncedSearch && (
            <Badge tone="neutral" className="gap-1.5">
              Query: “{debouncedSearch}”
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => setSearchQuery('')}
                className="cursor-pointer hover:text-brand-ink"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {activeCategoryName && (
            <Badge tone="primary" className="gap-1.5">
              {activeCategoryName}
              <button
                type="button"
                aria-label="Clear category filter"
                onClick={() => setCategoryId('')}
                className="cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {maxDistanceMeters && (
            <Badge tone="teal" className="gap-1.5">
              ≤ {Math.round(maxDistanceMeters / 1000)} km
              <button
                type="button"
                aria-label="Clear distance filter"
                onClick={() => setMaxDistanceMeters(undefined)}
                className="cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {minRating && (
            <Badge tone="teal" className="gap-1.5">
              ★ {minRating}+
              <button
                type="button"
                aria-label="Clear rating filter"
                onClick={() => setMinRating(undefined)}
                className="cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          <button
            type="button"
            onClick={resetFilters}
            className="font-semibold text-brand-primary hover:underline cursor-pointer"
          >
            Clear all
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[290px_1fr]">
        {/* Desktop Filter Sidebar */}
        <aside className="hidden lg:block">
          <Card className="sticky top-24 p-5">{filterPanelContent}</Card>
        </aside>

        {/* Mobile Filter Drawer */}
        {mobileFiltersOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-zinc-950/50"
              onClick={() => setMobileFiltersOpen(false)}
            />
            <div className="relative z-10 ml-auto flex h-full w-80 max-w-full flex-col overflow-y-auto bg-surface-card p-5 shadow-xl">
              <div className="mb-4 flex items-center justify-between border-b border-border-subtle pb-3">
                <span className="font-semibold text-brand-ink">Refine Discovery</span>
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {filterPanelContent}
              <Button className="mt-6 w-full" onClick={() => setMobileFiltersOpen(false)}>
                Show Results
              </Button>
            </div>
          </div>
        )}

        {/* Discovery Results */}
        <div className="space-y-6">
          {discoveryQuery.isLoading ? (
            <SkeletonCardGrid count={6} />
          ) : discoveryQuery.isError ? (
            <ErrorState
              title="Search request failed"
              message="Could not retrieve nearby vendors. Please try again."
              onRetry={() => void discoveryQuery.refetch()}
            />
          ) : discoveryQuery.data && discoveryQuery.data.items.length > 0 ? (
            <>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {discoveryQuery.data.items.map((vendor) => (
                  <VendorDiscoveryCard key={vendor._id} vendor={vendor} />
                ))}
              </div>

              <PaginationBar
                page={discoveryQuery.data.meta.page}
                totalPages={discoveryQuery.data.meta.totalPages}
                totalItems={discoveryQuery.data.meta.total}
                onPageChange={setPage}
              />
            </>
          ) : (
            <EmptyState
              title="No matching tent houses found"
              description="No approved vendors matched your current distance, price, or availability filters."
              actionLabel="Reset Filters"
              onAction={resetFilters}
            />
          )}
        </div>
      </div>

      <LocationPickerModal open={locationModalOpen} onClose={() => setLocationModalOpen(false)} />
    </div>
  );
}
