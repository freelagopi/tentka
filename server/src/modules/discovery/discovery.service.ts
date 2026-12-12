import { PipelineStage, Types } from 'mongoose';
import { NotFoundError } from '../../utils/AppError';
import { validateBookingDateWindow } from '../../utils/tzDates';
import { CategoryModel } from '../categories/category.model';
import { EquipmentDoc, EquipmentModel } from '../equipment/equipment.model';
import { BatchItemLike, computeBatchAvailability } from '../inventory/inventoryRead.service';
import { EventPackageModel } from '../packages/eventPackage.model';
import { PlatformConfigModel } from '../platformConfig/platformConfig.model';
import { VendorModel } from '../vendors/vendor.model';
import { FeaturedDiscoveryQuery, NearbyDiscoveryQuery } from './discovery.validation';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PUBLIC_VENDOR_PROJECT = {
  _id: 1,
  businessName: 1,
  slug: 1,
  description: 1,
  timezone: 1,
  logo: 1,
  bannerImages: 1,
  address: {
    line1: 1,
    landmark: 1,
    city: 1,
    state: 1,
    pincode: 1,
  },
  location: 1,
  serviceRadiusKm: 1,
  ratingSummary: 1,
  approvalStatus: 1,
  pricingConfig: {
    baseDeliveryFeePaise: 1,
    perKmDeliveryFeePaise: 1,
    defaultInstallationFeePaise: 1,
    advancePaymentPercent: 1,
    gstRegistered: 1,
  },
  distanceMeters: 1,
};

interface PublicVendorAgg {
  _id: Types.ObjectId;
  businessName: string;
  slug: string;
  description: string;
  timezone: string;
  logo?: { publicId: string; url: string };
  bannerImages: Array<{ publicId: string; url: string }>;
  address: {
    line1: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
  };
  serviceRadiusKm: number;
  ratingSummary: { average: number; count: number };
  approvalStatus: 'APPROVED';
  pricingConfig: {
    baseDeliveryFeePaise: number;
    perKmDeliveryFeePaise: number;
    defaultInstallationFeePaise: number;
    advancePaymentPercent: number;
    gstRegistered: boolean;
  };
  distanceMeters?: number;
}

export async function discoverNearbyVendors(query: NearbyDiscoveryQuery) {
  const {
    lat,
    lng,
    city,
    startDate,
    endDate,
    q,
    categoryId,
    minPricePaise,
    maxPricePaise,
    minRating,
    maxDistanceMeters,
    availableOnly,
    sort,
    page,
    limit,
  } = query;

  const config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean();
  if (startDate && endDate) {
    validateBookingDateWindow({
      eventStartDate: startDate,
      eventEndDate: endDate,
      vendorTimezone: 'Asia/Kolkata',
      maxBookingDurationDays: config?.maxBookingDurationDays ?? 30,
      maxAdvanceBookingDays: config?.maxAdvanceBookingDays ?? 365,
    });
  }

  const pipeline: PipelineStage[] = [];

  if (lat !== undefined && lng !== undefined) {
    pipeline.push({
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distanceMeters',
        spherical: true,
        ...(maxDistanceMeters ? { maxDistance: maxDistanceMeters } : {}),
        query: {
          approvalStatus: 'APPROVED',
          isActive: true,
        },
      },
    });
    // Enforce vendor's own serviceable delivery radius (serviceRadiusKm * 1000)
    pipeline.push({
      $match: {
        $expr: {
          $lte: ['$distanceMeters', { $multiply: ['$serviceRadiusKm', 1000] }],
        },
      },
    });
  } else {
    const matchFilter: Record<string, unknown> = {
      approvalStatus: 'APPROVED',
      isActive: true,
    };
    if (city) {
      matchFilter['address.city'] = { $regex: escapeRegex(city), $options: 'i' };
    }
    pipeline.push({ $match: matchFilter });
  }

  if (minRating !== undefined) {
    pipeline.push({
      $match: {
        'ratingSummary.average': { $gte: minRating },
      },
    });
  }

  pipeline.push({ $project: PUBLIC_VENDOR_PROJECT });

  const candidateVendors = (await VendorModel.aggregate(pipeline)) as PublicVendorAgg[];
  if (candidateVendors.length === 0) {
    return {
      items: [],
      meta: { page, limit, total: 0, totalPages: 1 },
    };
  }

  const vendorIds = candidateVendors.map((v) => v._id);

  // Query active equipment for candidate approved vendors
  const eqFilter: Record<string, unknown> = {
    vendorId: { $in: vendorIds },
    isDeleted: false,
    isAvailable: true,
  };
  if (categoryId) {
    eqFilter.categoryId = new Types.ObjectId(categoryId);
  }
  if (minPricePaise !== undefined || maxPricePaise !== undefined) {
    const rateFilter: Record<string, number> = {};
    if (minPricePaise !== undefined) rateFilter.$gte = minPricePaise;
    if (maxPricePaise !== undefined) rateFilter.$lte = maxPricePaise;
    eqFilter.dailyRatePaise = rateFilter;
  }

  const allCandidateEquipment = await EquipmentModel.find(eqFilter)
    .select(
      '_id vendorId categoryId name slug dailyRatePaise totalQuantity minOrderQuantity setupBufferDays pickupBufferDays images isAvailable isDeleted unitLabel',
    )
    .lean();

  // Optional batch availability computation when customer selects event dates
  const availabilityByVendor = new Map<string, Map<string, number>>();
  if (startDate && endDate && allCandidateEquipment.length > 0) {
    const vendorTzMap = new Map(
      candidateVendors.map((v) => [v._id.toString(), v.timezone || 'Asia/Kolkata']),
    );
    const itemsByTz = new Map<string, typeof allCandidateEquipment>();

    for (const eq of allCandidateEquipment) {
      const tz = vendorTzMap.get(eq.vendorId.toString()) || 'Asia/Kolkata';
      const arr = itemsByTz.get(tz) || [];
      arr.push(eq);
      itemsByTz.set(tz, arr);
    }

    for (const [tz, eqList] of itemsByTz.entries()) {
      const batch = await computeBatchAvailability({
        items: eqList,
        vendorTimezone: tz,
        startDate,
        endDate,
      });
      for (const eq of eqList) {
        const vKey = eq.vendorId.toString();
        const vMap = availabilityByVendor.get(vKey) || new Map<string, number>();
        vMap.set(eq._id.toString(), batch.get(eq._id.toString())?.availableQuantity ?? 0);
        availabilityByVendor.set(vKey, vMap);
      }
    }
  }

  const searchRegex = q ? new RegExp(escapeRegex(q), 'i') : null;
  const hasEquipmentFilter = Boolean(
    categoryId || minPricePaise !== undefined || maxPricePaise !== undefined,
  );

  const enriched = candidateVendors
    .map((vendor) => {
      const vIdStr = vendor._id.toString();
      const vendorItems = allCandidateEquipment.filter((e) => e.vendorId.toString() === vIdStr);
      const vAvailMap = availabilityByVendor.get(vIdStr);

      const vendorNameMatches = searchRegex ? searchRegex.test(vendor.businessName) : true;
      const matchingItemsByQuery = searchRegex
        ? vendorItems.filter((e) => searchRegex.test(e.name) || vendorNameMatches)
        : vendorItems;

      if (hasEquipmentFilter && vendorItems.length === 0) {
        return null;
      }

      if (searchRegex && !vendorNameMatches && matchingItemsByQuery.length === 0) {
        return null;
      }

      const relevantItems = matchingItemsByQuery.length > 0 ? matchingItemsByQuery : vendorItems;
      const availableItemsForDates =
        startDate && endDate && vAvailMap
          ? relevantItems.filter(
              (eq) => (vAvailMap.get(eq._id.toString()) ?? 0) >= eq.minOrderQuantity,
            )
          : relevantItems;

      if (availableOnly && startDate && endDate && availableItemsForDates.length === 0) {
        return null;
      }

      const rateCandidates = relevantItems.map((e) => e.dailyRatePaise);
      const startingRatePaise = rateCandidates.length > 0 ? Math.min(...rateCandidates) : null;

      return {
        _id: vIdStr,
        businessName: vendor.businessName,
        slug: vendor.slug,
        description: vendor.description,
        city: vendor.address?.city || '',
        area: vendor.address?.line1 || '',
        pincode: vendor.address?.pincode || '',
        serviceRadiusKm: vendor.serviceRadiusKm,
        distanceMeters:
          vendor.distanceMeters !== undefined ? Math.round(vendor.distanceMeters) : null,
        bannerUrl: vendor.bannerImages?.[0]?.url || vendor.logo?.url || null,
        ratingSummary: vendor.ratingSummary,
        advancePaymentPercent: vendor.pricingConfig?.advancePaymentPercent ?? 30,
        startingRatePaise,
        matchingEquipmentCount: relevantItems.length,
        availableEquipmentCountForDates:
          startDate && endDate ? availableItemsForDates.length : relevantItems.length,
        isVerified: true,
        timezone: vendor.timezone || 'Asia/Kolkata',
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const effectiveSort = sort || (lat !== undefined && lng !== undefined ? 'distance' : 'rating');
  enriched.sort((a, b) => {
    if (effectiveSort === 'distance') {
      const da = a.distanceMeters ?? Number.MAX_SAFE_INTEGER;
      const db = b.distanceMeters ?? Number.MAX_SAFE_INTEGER;
      return da - db || b.ratingSummary.average - a.ratingSummary.average;
    }
    if (effectiveSort === 'rating') {
      return (
        b.ratingSummary.average - a.ratingSummary.average ||
        b.ratingSummary.count - a.ratingSummary.count
      );
    }
    if (effectiveSort === 'price_asc') {
      const pa = a.startingRatePaise ?? Number.MAX_SAFE_INTEGER;
      const pb = b.startingRatePaise ?? Number.MAX_SAFE_INTEGER;
      return pa - pb;
    }
    const pa = a.startingRatePaise ?? 0;
    const pb = b.startingRatePaise ?? 0;
    return pb - pa;
  });

  const total = enriched.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const skip = (page - 1) * limit;
  const paginatedItems = enriched.slice(skip, skip + limit);

  return {
    items: paginatedItems,
    meta: { page, limit, total, totalPages },
  };
}

export async function getFeaturedMarketplaceItems(query: FeaturedDiscoveryQuery) {
  const { lat, lng, startDate, endDate, limit } = query;

  if (startDate && endDate) {
    validateBookingDateWindow({
      eventStartDate: startDate,
      eventEndDate: endDate,
      vendorTimezone: 'Asia/Kolkata',
    });
  }

  let approvedVendors: PublicVendorAgg[] = [];
  if (lat !== undefined && lng !== undefined) {
    approvedVendors = (await VendorModel.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [lng, lat] },
          distanceField: 'distanceMeters',
          spherical: true,
          query: { approvalStatus: 'APPROVED', isActive: true },
        },
      },
      {
        $match: {
          $expr: { $lte: ['$distanceMeters', { $multiply: ['$serviceRadiusKm', 1000] }] },
        },
      },
      { $project: PUBLIC_VENDOR_PROJECT },
    ])) as PublicVendorAgg[];
  } else {
    approvedVendors = (await VendorModel.find({
      approvalStatus: 'APPROVED',
      isActive: true,
    })
      .select('_id businessName slug address serviceRadiusKm ratingSummary timezone pricingConfig')
      .lean()) as unknown as PublicVendorAgg[];
  }

  if (approvedVendors.length === 0) {
    return { featuredEquipment: [], featuredPackages: [] };
  }

  const vendorMap = new Map(approvedVendors.map((v) => [v._id.toString(), v]));
  const vendorIds = approvedVendors.map((v) => v._id);

  const [featuredEquipmentRaw, featuredPackagesRaw] = await Promise.all([
    EquipmentModel.find({
      vendorId: { $in: vendorIds },
      isDeleted: false,
      isAvailable: true,
      isFeatured: true,
    })
      .limit(limit)
      .populate('categoryId', 'name slug')
      .lean(),
    EventPackageModel.find({
      vendorId: { $in: vendorIds },
      isDeleted: false,
      isActive: true,
      isFeatured: true,
    })
      .limit(limit)
      .lean(),
  ]);

  let availMap = new Map<string, number>();
  if (startDate && endDate && featuredEquipmentRaw.length > 0) {
    const batch = await computeBatchAvailability({
      items: featuredEquipmentRaw as unknown as EquipmentDoc[],
      vendorTimezone: 'Asia/Kolkata',
      startDate,
      endDate,
    });
    availMap = new Map(Array.from(batch.entries()).map(([k, v]) => [k, v.availableQuantity]));
  }

  const featuredEquipment = featuredEquipmentRaw.map((eq) => {
    const v = vendorMap.get(eq.vendorId.toString());
    const cat = eq.categoryId as unknown as {
      _id?: Types.ObjectId;
      name?: string;
      slug?: string;
    } | null;
    return {
      _id: eq._id.toString(),
      name: eq.name,
      slug: eq.slug,
      dailyRatePaise: eq.dailyRatePaise,
      unitLabel: eq.unitLabel,
      totalQuantity: eq.totalQuantity,
      minOrderQuantity: eq.minOrderQuantity,
      setupBufferDays: eq.setupBufferDays,
      pickupBufferDays: eq.pickupBufferDays,
      imageUrl: eq.images?.[0]?.url || null,
      categoryName: cat?.name || 'Event Equipment',
      availableQuantityForDates:
        startDate && endDate
          ? (availMap.get(eq._id.toString()) ?? eq.totalQuantity)
          : eq.totalQuantity,
      vendor: v
        ? {
            _id: v._id.toString(),
            businessName: v.businessName,
            slug: v.slug,
            city: v.address?.city || '',
            ratingSummary: v.ratingSummary,
            distanceMeters: v.distanceMeters !== undefined ? Math.round(v.distanceMeters) : null,
          }
        : null,
    };
  });

  const featuredPackages = featuredPackagesRaw.map((pkg) => {
    const v = vendorMap.get(pkg.vendorId.toString());
    return {
      _id: pkg._id.toString(),
      name: pkg.name,
      description: pkg.description,
      eventType: pkg.eventType,
      guestCapacity: pkg.guestCapacity,
      packageDailyRatePaise: pkg.packageDailyRatePaise,
      imageUrl: pkg.images?.[0]?.url || null,
      itemCount: pkg.items.length,
      vendor: v
        ? {
            _id: v._id.toString(),
            businessName: v.businessName,
            slug: v.slug,
            city: v.address?.city || '',
            ratingSummary: v.ratingSummary,
          }
        : null,
    };
  });

  return { featuredEquipment, featuredPackages };
}

export async function getPublicVendorStorefront(params: {
  slug: string;
  startDate?: string;
  endDate?: string;
  categoryId?: string;
}) {
  const { slug, startDate, endDate, categoryId } = params;

  const vendor = await VendorModel.findOne({
    slug: slug.toLowerCase(),
    approvalStatus: 'APPROVED',
    isActive: true,
  })
    .select(
      '_id businessName slug description timezone logo bannerImages address location serviceRadiusKm ratingSummary pricingConfig',
    )
    .lean();

  if (!vendor) {
    throw new NotFoundError('Approved vendor storefront not found', 'VENDOR_NOT_FOUND');
  }

  const vendorTimezone = vendor.timezone || 'Asia/Kolkata';
  const config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean();
  let rentalDays: number | null = null;

  if (startDate && endDate) {
    const validated = validateBookingDateWindow({
      eventStartDate: startDate,
      eventEndDate: endDate,
      vendorTimezone,
      maxBookingDurationDays: config?.maxBookingDurationDays ?? 30,
      maxAdvanceBookingDays: config?.maxAdvanceBookingDays ?? 365,
    });
    rentalDays = validated.rentalDays;
  }

  const eqQuery: Record<string, unknown> = {
    vendorId: vendor._id,
    isDeleted: false,
    isAvailable: true,
  };
  if (categoryId) {
    eqQuery.categoryId = new Types.ObjectId(categoryId);
  }

  const [allVendorEquipment, packages] = await Promise.all([
    EquipmentModel.find({ vendorId: vendor._id, isDeleted: false, isAvailable: true })
      .sort({ isFeatured: -1, name: 1 })
      .lean(),
    EventPackageModel.find({ vendorId: vendor._id, isDeleted: false, isActive: true })
      .sort({ isFeatured: -1, name: 1 })
      .lean(),
  ]);

  const categoryIds = Array.from(new Set(allVendorEquipment.map((e) => e.categoryId.toString())));
  const categories = await CategoryModel.find({
    _id: { $in: categoryIds },
    isActive: true,
  })
    .sort({ displayOrder: 1, name: 1 })
    .select('_id name slug iconName')
    .lean();

  const categoryNameMap = new Map(categories.map((c) => [c._id.toString(), c.name]));

  // Compute batch availability across all vendor equipment (for both SKUs & packages!)
  let availabilityMap = new Map<
    string,
    { availableQuantity: number; allocationStartDate: string; allocationEndDate: string }
  >();

  if (startDate && endDate && allVendorEquipment.length > 0) {
    // Also check if package buffers exceed item buffers when computing package bottlenecks
    const batch = await computeBatchAvailability({
      items: allVendorEquipment as unknown as EquipmentDoc[],
      vendorTimezone,
      startDate,
      endDate,
    });
    availabilityMap = batch;
  }

  const filteredEquipment = categoryId
    ? allVendorEquipment.filter((e) => e.categoryId.toString() === categoryId)
    : allVendorEquipment;

  const equipmentLookup = new Map(allVendorEquipment.map((e) => [e._id.toString(), e]));

  const equipmentResponse = filteredEquipment.map((eq) => {
    const avail = availabilityMap.get(eq._id.toString());
    const availableQuantity = avail ? avail.availableQuantity : eq.totalQuantity;
    return {
      _id: eq._id.toString(),
      name: eq.name,
      slug: eq.slug,
      description: eq.description,
      categoryId: eq.categoryId.toString(),
      categoryName: categoryNameMap.get(eq.categoryId.toString()) || 'Equipment',
      specifications: eq.specifications,
      images: eq.images,
      totalQuantity: eq.totalQuantity,
      dailyRatePaise: eq.dailyRatePaise,
      securityDepositPaise: eq.securityDepositPaise,
      installationChargePaise: eq.installationChargePaise,
      setupBufferDays: eq.setupBufferDays,
      pickupBufferDays: eq.pickupBufferDays,
      minOrderQuantity: eq.minOrderQuantity,
      unitLabel: eq.unitLabel,
      isFeatured: eq.isFeatured,
      availability:
        startDate && endDate && avail
          ? {
              informational: true,
              availableQuantity,
              isAvailableForDates: availableQuantity >= eq.minOrderQuantity,
              allocationStartDate: avail.allocationStartDate,
              allocationEndDate: avail.allocationEndDate,
            }
          : null,
    };
  });

  // Package availability checks bottleneck across every included item with max(itemBuffer, packageBuffer)
  let pkgItemAvailabilityMap = availabilityMap;
  if (startDate && endDate && packages.length > 0) {
    const packageExpandedVirtualItems: BatchItemLike[] = [];
    for (const pkg of packages) {
      for (const line of pkg.items) {
        const eq = equipmentLookup.get(line.equipmentId.toString());
        if (eq) {
          packageExpandedVirtualItems.push({
            _id: eq._id,
            totalQuantity: eq.totalQuantity,
            minOrderQuantity: eq.minOrderQuantity,
            isAvailable: eq.isAvailable,
            isDeleted: eq.isDeleted,
            setupBufferDays: Math.max(eq.setupBufferDays, pkg.setupBufferDays),
            pickupBufferDays: Math.max(eq.pickupBufferDays, pkg.pickupBufferDays),
          });
        }
      }
    }
    if (packageExpandedVirtualItems.length > 0) {
      pkgItemAvailabilityMap = await computeBatchAvailability({
        items: packageExpandedVirtualItems,
        vendorTimezone,
        startDate,
        endDate,
      });
    }
  }

  const packagesResponse = packages.map((pkg) => {
    let availablePackageQuantity: number | null = null;
    if (startDate && endDate) {
      let minPackages = Number.MAX_SAFE_INTEGER;
      for (const line of pkg.items) {
        const avail = pkgItemAvailabilityMap.get(line.equipmentId.toString());
        const eqAvail = avail?.availableQuantity ?? 0;
        const possible = Math.floor(eqAvail / line.quantity);
        if (possible < minPackages) minPackages = possible;
      }
      availablePackageQuantity =
        minPackages === Number.MAX_SAFE_INTEGER ? 0 : Math.max(0, minPackages);
    }

    return {
      _id: pkg._id.toString(),
      name: pkg.name,
      description: pkg.description,
      eventType: pkg.eventType,
      guestCapacity: pkg.guestCapacity,
      images: pkg.images,
      packageDailyRatePaise: pkg.packageDailyRatePaise,
      installationChargePaise: pkg.installationChargePaise,
      securityDepositPaise: pkg.securityDepositPaise,
      setupBufferDays: pkg.setupBufferDays,
      pickupBufferDays: pkg.pickupBufferDays,
      items: pkg.items.map((line) => {
        const eq = equipmentLookup.get(line.equipmentId.toString());
        return {
          equipmentId: line.equipmentId.toString(),
          name: eq?.name || 'Equipment Item',
          quantity: line.quantity,
          unitLabel: eq?.unitLabel || 'Unit',
        };
      }),
      availability:
        startDate && endDate
          ? {
              informational: true,
              availableQuantity: availablePackageQuantity ?? 0,
              isAvailableForDates: (availablePackageQuantity ?? 0) >= 1,
            }
          : null,
    };
  });

  // Explicitly construct safe public pricingConfig (never expose commissionRateBps)
  const publicPricingConfig = {
    baseDeliveryFeePaise: vendor.pricingConfig?.baseDeliveryFeePaise ?? 0,
    perKmDeliveryFeePaise: vendor.pricingConfig?.perKmDeliveryFeePaise ?? 0,
    defaultInstallationFeePaise: vendor.pricingConfig?.defaultInstallationFeePaise ?? 0,
    advancePaymentPercent: vendor.pricingConfig?.advancePaymentPercent ?? 30,
    gstRegistered: vendor.pricingConfig?.gstRegistered ?? true,
  };

  return {
    vendor: {
      _id: vendor._id.toString(),
      businessName: vendor.businessName,
      slug: vendor.slug,
      description: vendor.description,
      timezone: vendorTimezone,
      logo: vendor.logo || null,
      bannerImages: vendor.bannerImages || [],
      address: {
        line1: vendor.address?.line1 || '',
        landmark: vendor.address?.landmark || '',
        city: vendor.address?.city || '',
        state: vendor.address?.state || '',
        pincode: vendor.address?.pincode || '',
      },
      serviceRadiusKm: vendor.serviceRadiusKm,
      ratingSummary: vendor.ratingSummary,
      pricingConfig: publicPricingConfig,
      isVerified: true,
    },
    rentalDays,
    categories,
    equipment: equipmentResponse,
    packages: packagesResponse,
  };
}
