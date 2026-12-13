import { BadgeCheck, MapPin, PackageCheck, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { formatDistanceMeters, formatPaiseToINR } from '@/lib/format';
import { NearbyVendorSummary } from '../marketplaceApi';
import { EquipmentImage } from './EquipmentImage';

export function VendorDiscoveryCard({ vendor }: { vendor: NearbyVendorSummary }) {
  return (
    <Link
      to={`/vendors/${vendor.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-card shadow-2xs transition-all hover:border-brand-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-100">
        <EquipmentImage
          src={vendor.bannerUrl}
          alt={vendor.businessName}
          className="h-full w-full transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          {vendor.isVerified && (
            <Badge tone="teal" className="bg-white/95 backdrop-blur-xs">
              <BadgeCheck className="h-3.5 w-3.5 text-brand-secondary" />
              Verified
            </Badge>
          )}
        </div>
        {vendor.distanceMeters !== null && (
          <div className="absolute bottom-3 left-3 rounded-lg bg-zinc-950/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs">
            {formatDistanceMeters(vendor.distanceMeters)} away
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-1 font-display text-base font-bold text-brand-ink group-hover:text-brand-primary">
              {vendor.businessName}
            </h3>
            {vendor.ratingSummary.count > 0 ? (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white"
                aria-label={`Rated ${vendor.ratingSummary.average.toFixed(1)} out of 5`}
              >
                {vendor.ratingSummary.average.toFixed(1)}
                <Star className="h-3 w-3 fill-current" />
              </span>
            ) : (
              <Badge tone="neutral" className="shrink-0 text-[10px]">
                New Partner
              </Badge>
            )}
          </div>

          <p className="flex items-center gap-1 text-xs text-zinc-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="truncate">
              {vendor.area ? `${vendor.area}, ` : ''}
              {vendor.city} • {vendor.serviceRadiusKm} km coverage
            </span>
          </p>

          <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600">
            {vendor.description || 'Verified event equipment and tent house rental partner.'}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-xs">
          <div>
            {vendor.startingRatePaise !== null ? (
              <span className="tabular-nums-money font-bold text-brand-ink">
                Starts {formatPaiseToINR(vendor.startingRatePaise)}
                <span className="font-sans font-normal text-zinc-500">/day</span>
              </span>
            ) : (
              <span className="text-zinc-500">View Catalogue</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-medium text-brand-secondary">
              <PackageCheck className="h-3.5 w-3.5" />
              {vendor.availableEquipmentCountForDates} ready
            </span>
            <Badge tone="warning">{vendor.advancePaymentPercent}% adv</Badge>
          </div>
        </div>
      </div>
    </Link>
  );
}
