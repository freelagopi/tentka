import { BadgeCheck, MapPin, Star, Store } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { formatDistanceMeters, formatPaiseToINR } from '@/lib/format';
import { NearbyVendorSummary } from '../marketplaceApi';
import { EquipmentImage } from './EquipmentImage';

export function VendorDiscoveryCard({ vendor }: { vendor: NearbyVendorSummary }) {
  const isAvailable = vendor.availableEquipmentCountForDates > 0;

  return (
    <Link
      to={`/vendors/${vendor.slug}`}
      className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-border-subtle bg-surface-card p-3.5 shadow-2xs transition-all hover:border-brand-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
    >
      <div className="flex items-start gap-3.5">
        <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
          <EquipmentImage
            src={vendor.bannerUrl}
            alt={vendor.businessName}
            fallbackHint={`${vendor.businessName} wedding pandal`}
            className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
          />
          {vendor.isVerified && <span className="sr-only">Verified Vendor</span>}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="truncate font-display text-sm font-bold text-brand-ink group-hover:text-brand-primary">
                  {vendor.businessName}
                </h3>
                {vendor.isVerified && (
                  <Badge tone="success" className="shrink-0 px-1.5 py-0 text-[10px]">
                    <BadgeCheck className="h-3 w-3" />
                    Verified
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-500">
                <MapPin className="h-3 w-3 shrink-0 text-brand-primary" />
                <span className="truncate">
                  {vendor.area ? `${vendor.area}, ` : ''}
                  {vendor.city}
                  {vendor.distanceMeters !== null
                    ? ` • ${formatDistanceMeters(vendor.distanceMeters)}`
                    : ` • ${vendor.serviceRadiusKm} km radius`}
                </span>
              </p>
            </div>

            {vendor.startingRatePaise !== null && (
              <div className="shrink-0 text-right">
                <p className="tabular-nums-money text-xs font-extrabold text-brand-ink">
                  From {formatPaiseToINR(vendor.startingRatePaise)}
                </p>
                <p className="text-[10px] text-zinc-500">/ day</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {vendor.ratingSummary.count > 0 ? (
              <span
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-ink"
                aria-label={`Rated ${vendor.ratingSummary.average.toFixed(1)} out of 5`}
              >
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {vendor.ratingSummary.average.toFixed(1)}{' '}
                <span className="font-normal text-zinc-500">
                  ({vendor.ratingSummary.count} reviews)
                </span>
              </span>
            ) : (
              <span className="text-[11px] font-medium text-zinc-500">
                {vendor.matchingEquipmentCount} SKUs listed
              </span>
            )}

            <Badge tone={isAvailable ? 'success' : 'warning'} className="text-[10px]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isAvailable ? 'bg-emerald-600' : 'bg-amber-600'
                }`}
              />
              {isAvailable ? `${vendor.availableEquipmentCountForDates} Ready` : 'Limited'}
            </Badge>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-subtle pt-2.5 text-[11px]">
        <div className="flex items-center gap-1.5 text-zinc-500">
          <Badge tone="warning" className="text-[10px]">
            {vendor.advancePaymentPercent}% adv
          </Badge>
          <span>{vendor.timezone}</span>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-brand-primary-soft px-2.5 py-1 text-xs font-semibold text-brand-primary transition-colors group-hover:bg-brand-primary group-hover:text-white">
          <Store className="h-3.5 w-3.5" />
          View Store
        </span>
      </div>
    </Link>
  );
}
