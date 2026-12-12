import { apiClient } from '@/lib/axios';

export interface MarketplaceCategory {
  _id: string;
  name: string;
  slug: string;
  description: string;
  iconName: string;
  displayOrder: number;
}

export interface NearbyVendorSummary {
  _id: string;
  businessName: string;
  slug: string;
  description: string;
  city: string;
  area: string;
  pincode: string;
  serviceRadiusKm: number;
  distanceMeters: number | null;
  bannerUrl: string | null;
  ratingSummary: { average: number; count: number };
  advancePaymentPercent: number;
  startingRatePaise: number | null;
  matchingEquipmentCount: number;
  availableEquipmentCountForDates: number;
  isVerified: boolean;
  timezone: string;
}

export interface NearbyDiscoveryParams {
  lat?: number | null;
  lng?: number | null;
  city?: string;
  startDate?: string;
  endDate?: string;
  q?: string;
  categoryId?: string;
  minPricePaise?: number;
  maxPricePaise?: number;
  minRating?: number;
  maxDistanceMeters?: number;
  availableOnly?: boolean;
  sort?: 'distance' | 'rating' | 'price_asc' | 'price_desc';
  page?: number;
  limit?: number;
}

export interface FeaturedEquipmentItem {
  _id: string;
  name: string;
  slug: string;
  dailyRatePaise: number;
  unitLabel: string;
  totalQuantity: number;
  minOrderQuantity: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  imageUrl: string | null;
  categoryName: string;
  availableQuantityForDates: number;
  vendor: {
    _id: string;
    businessName: string;
    slug: string;
    city: string;
    ratingSummary: { average: number; count: number };
    distanceMeters: number | null;
  } | null;
}

export interface FeaturedPackageItem {
  _id: string;
  name: string;
  description: string;
  eventType: string;
  guestCapacity: number;
  packageDailyRatePaise: number;
  imageUrl: string | null;
  itemCount: number;
  vendor: {
    _id: string;
    businessName: string;
    slug: string;
    city: string;
    ratingSummary: { average: number; count: number };
  } | null;
}

export interface StorefrontEquipment {
  _id: string;
  name: string;
  slug: string;
  description: string;
  categoryId: string;
  categoryName: string;
  specifications: Array<{ key: string; value: string }>;
  images: Array<{ publicId: string; url: string; isPrimary: boolean }>;
  totalQuantity: number;
  dailyRatePaise: number;
  securityDepositPaise: number;
  installationChargePaise: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  minOrderQuantity: number;
  unitLabel: string;
  isFeatured: boolean;
  availability: {
    informational: boolean;
    availableQuantity: number;
    isAvailableForDates: boolean;
    allocationStartDate: string;
    allocationEndDate: string;
  } | null;
}

export interface StorefrontPackage {
  _id: string;
  name: string;
  description: string;
  eventType: string;
  guestCapacity: number;
  images: Array<{ publicId: string; url: string }>;
  packageDailyRatePaise: number;
  installationChargePaise: number;
  securityDepositPaise: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  items: Array<{
    equipmentId: string;
    name: string;
    quantity: number;
    unitLabel: string;
  }>;
  availability: {
    informational: boolean;
    availableQuantity: number;
    isAvailableForDates: boolean;
  } | null;
}

export interface VendorStorefrontPayload {
  vendor: {
    _id: string;
    businessName: string;
    slug: string;
    description: string;
    timezone: string;
    logo: { publicId: string; url: string } | null;
    bannerImages: Array<{ publicId: string; url: string }>;
    address: {
      line1: string;
      landmark: string;
      city: string;
      state: string;
      pincode: string;
    };
    serviceRadiusKm: number;
    ratingSummary: { average: number; count: number };
    pricingConfig: {
      baseDeliveryFeePaise: number;
      perKmDeliveryFeePaise: number;
      defaultInstallationFeePaise: number;
      advancePaymentPercent: number;
      gstRegistered: boolean;
    };
    isVerified: boolean;
  };
  rentalDays: number | null;
  categories: Array<{ _id: string; name: string; slug: string; iconName: string }>;
  equipment: StorefrontEquipment[];
  packages: StorefrontPackage[];
}

export interface EquipmentAvailabilityResponse {
  equipmentId: string;
  equipmentName: string;
  availableQuantity: number;
  isAvailable: boolean;
  canMeetMinOrder: boolean;
  minOrderQuantity: number;
  effectiveWindow: {
    eventStartDate: string;
    eventEndDate: string;
    allocationStartDate: string;
    allocationEndDate: string;
    totalBlockedDays: number;
  };
  informational: true;
  disclaimer: string;
}

export async function fetchCategories(): Promise<MarketplaceCategory[]> {
  const res = await apiClient.get<{ data: MarketplaceCategory[] }>('/categories');
  return res.data.data;
}

export async function fetchNearbyVendors(params: NearbyDiscoveryParams): Promise<{
  items: NearbyVendorSummary[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}> {
  const queryParams: Record<string, string | number | boolean> = {};
  if (
    params.lat !== null &&
    params.lat !== undefined &&
    params.lng !== null &&
    params.lng !== undefined
  ) {
    queryParams.lat = params.lat;
    queryParams.lng = params.lng;
  } else if (params.city) {
    queryParams.city = params.city;
  }
  if (params.startDate && params.endDate) {
    queryParams.startDate = params.startDate;
    queryParams.endDate = params.endDate;
  }
  if (params.q) queryParams.q = params.q;
  if (params.categoryId) queryParams.categoryId = params.categoryId;
  if (params.minPricePaise !== undefined) queryParams.minPricePaise = params.minPricePaise;
  if (params.maxPricePaise !== undefined) queryParams.maxPricePaise = params.maxPricePaise;
  if (params.minRating !== undefined) queryParams.minRating = params.minRating;
  if (params.maxDistanceMeters !== undefined)
    queryParams.maxDistanceMeters = params.maxDistanceMeters;
  if (params.availableOnly !== undefined) queryParams.availableOnly = params.availableOnly;
  if (params.sort) queryParams.sort = params.sort;
  if (params.page) queryParams.page = params.page;
  if (params.limit) queryParams.limit = params.limit;

  const res = await apiClient.get<{
    data: NearbyVendorSummary[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }>('/discovery/nearby', { params: queryParams });

  return { items: res.data.data, meta: res.data.meta };
}

export async function fetchFeaturedMarketplace(params: {
  lat?: number | null;
  lng?: number | null;
  startDate?: string;
  endDate?: string;
}): Promise<{
  featuredEquipment: FeaturedEquipmentItem[];
  featuredPackages: FeaturedPackageItem[];
}> {
  const queryParams: Record<string, string | number> = {};
  if (
    params.lat !== null &&
    params.lat !== undefined &&
    params.lng !== null &&
    params.lng !== undefined
  ) {
    queryParams.lat = params.lat;
    queryParams.lng = params.lng;
  }
  if (params.startDate && params.endDate) {
    queryParams.startDate = params.startDate;
    queryParams.endDate = params.endDate;
  }
  const res = await apiClient.get<{
    data: {
      featuredEquipment: FeaturedEquipmentItem[];
      featuredPackages: FeaturedPackageItem[];
    };
  }>('/discovery/featured', { params: queryParams });
  return res.data.data;
}

export async function fetchVendorStorefront(
  slug: string,
  params?: { startDate?: string; endDate?: string; categoryId?: string },
): Promise<VendorStorefrontPayload> {
  const res = await apiClient.get<{ data: VendorStorefrontPayload }>(`/vendors/${slug}`, {
    params,
  });
  return res.data.data;
}

export async function fetchEquipmentAvailability(
  equipmentId: string,
  params: { startDate: string; endDate: string; quantity?: number },
): Promise<EquipmentAvailabilityResponse> {
  const res = await apiClient.get<{ data: EquipmentAvailabilityResponse }>(
    `/equipment/${equipmentId}/availability`,
    { params },
  );
  return res.data.data;
}
