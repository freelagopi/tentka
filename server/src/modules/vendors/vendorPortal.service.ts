import crypto from 'crypto';
import { ClientSession, Types } from 'mongoose';
import {
  generatePrivateKycSignedUrl,
  uploadPrivateKycDocument,
  uploadPublicMarketplaceImage,
} from '../../config/cloudinary';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/AppError';
import { encryptSensitiveText, maskBankAccount, maskPanNumber } from '../../utils/crypto';
import { runWithRetryTransaction } from '../../utils/transaction';
import {
  addCalendarDays,
  assertValidCalendarDate,
  diffCalendarDays,
  enumerateCalendarDates,
  getTodayInTimezone,
  validateBookingDateWindow,
} from '../../utils/tzDates';
import { AuditLogModel } from '../audit/audit.model';
import { recordAuditLog } from '../audit/audit.service';
import { CategoryModel } from '../categories/category.model';
import { EquipmentDoc, EquipmentModel } from '../equipment/equipment.model';
import { InventoryAllocationModel } from '../inventory/inventoryAllocation.model';
import { InventoryHoldModel } from '../inventory/inventoryHold.model';
import { computeBatchAvailability } from '../inventory/inventoryRead.service';
import { EventPackageModel } from '../packages/eventPackage.model';
import { PlatformConfigModel } from '../platformConfig/platformConfig.model';
import { VendorDoc, VendorModel } from './vendor.model';

export interface ActorMeta {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateItemSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'item'}-${crypto.randomBytes(3).toString('hex')}`;
}

export async function getVendorDashboardOverview(vendor: VendorDoc) {
  const vendorId = vendor._id;
  const vendorTimezone = vendor.timezone || 'Asia/Kolkata';
  const todayTz = getTodayInTimezone(vendorTimezone);
  const horizonDate = addCalendarDays(todayTz, 14);

  const [
    totalActiveEquipment,
    availableEquipmentCount,
    unavailableEquipmentCount,
    archivedEquipmentCount,
    totalPackages,
    activePackagesCount,
    vendorWithKyc,
    activeEquipmentDocs,
    upcomingAllocations,
    recentEquipment,
    recentPackages,
    recentAudits,
  ] = await Promise.all([
    EquipmentModel.countDocuments({ vendorId, isDeleted: false }),
    EquipmentModel.countDocuments({ vendorId, isDeleted: false, isAvailable: true }),
    EquipmentModel.countDocuments({ vendorId, isDeleted: false, isAvailable: false }),
    EquipmentModel.countDocuments({ vendorId, isDeleted: true }),
    EventPackageModel.countDocuments({ vendorId, isDeleted: false }),
    EventPackageModel.countDocuments({ vendorId, isDeleted: false, isActive: true }),
    VendorModel.findById(vendorId).select('+kyc approvalStatus rejectionReason').lean(),
    EquipmentModel.find({ vendorId, isDeleted: false })
      .select('_id name totalQuantity minOrderQuantity isAvailable unitLabel')
      .lean(),
    InventoryAllocationModel.find({
      vendorId,
      allocationDate: { $gte: todayTz, $lte: horizonDate },
    }).lean(),
    EquipmentModel.find({ vendorId })
      .sort({ updatedAt: -1 })
      .limit(5)
      .select('_id name updatedAt isAvailable isDeleted totalQuantity dailyRatePaise')
      .lean(),
    EventPackageModel.find({ vendorId })
      .sort({ updatedAt: -1 })
      .limit(3)
      .select('_id name updatedAt isActive isDeleted packageDailyRatePaise')
      .lean(),
    AuditLogModel.find({
      actorId: vendor.userId,
      action: {
        $in: [
          'VENDOR_PROFILE_UPDATED',
          'EQUIPMENT_CREATED',
          'EQUIPMENT_UPDATED',
          'EQUIPMENT_ARCHIVED',
          'PACKAGE_CREATED',
          'PACKAGE_UPDATED',
          'PACKAGE_ARCHIVED',
          'VENDOR_KYC_UPDATED',
          'VENDOR_KYC_DOCUMENT_UPLOADED',
        ],
      },
    })
      .sort({ createdAt: -1 })
      .limit(8)
      .select('action entityType entityId createdAt')
      .lean(),
  ]);

  const peakReservedByEq = new Map<string, number>();
  for (const alloc of upcomingAllocations) {
    const k = alloc.equipmentId.toString();
    const totalRes = alloc.confirmedQuantity + alloc.heldQuantity;
    if (totalRes > (peakReservedByEq.get(k) ?? 0)) {
      peakReservedByEq.set(k, totalRes);
    }
  }

  const inventoryWarnings: Array<{
    equipmentId: string;
    equipmentName: string;
    severity: 'warning' | 'critical';
    message: string;
  }> = [];

  for (const eq of activeEquipmentDocs) {
    const eqId = eq._id.toString();
    const peak = peakReservedByEq.get(eqId) ?? 0;
    const minRemaining = Math.max(0, eq.totalQuantity - peak);

    if (eq.totalQuantity === 0 || (eq.isAvailable && minRemaining < eq.minOrderQuantity)) {
      inventoryWarnings.push({
        equipmentId: eqId,
        equipmentName: eq.name,
        severity: 'critical',
        message:
          eq.totalQuantity === 0
            ? 'Stock quantity is 0.'
            : `Upcoming 14-day remaining stock drops to ${minRemaining} (below min order ${eq.minOrderQuantity}).`,
      });
    } else if (eq.totalQuantity > 0 && peak / eq.totalQuantity >= 0.75) {
      inventoryWarnings.push({
        equipmentId: eqId,
        equipmentName: eq.name,
        severity: 'warning',
        message: `High utilization (${peak}/${eq.totalQuantity} reserved in next 14 days).`,
      });
    }
  }

  const kyc = vendorWithKyc?.kyc;
  const kycDocumentCount = kyc?.documents?.length ?? 0;
  const hasKycDetails = Boolean(kyc?.panNumberEncrypted && kyc?.bankAccountNumberEncrypted);

  return {
    vendor: {
      _id: vendor._id.toString(),
      businessName: vendor.businessName,
      slug: vendor.slug,
      approvalStatus: vendor.approvalStatus,
      rejectionReason: vendor.approvalStatus === 'REJECTED' ? vendor.rejectionReason || '' : '',
      timezone: vendorTimezone,
      serviceRadiusKm: vendor.serviceRadiusKm,
      advancePaymentPercent: vendor.pricingConfig?.advancePaymentPercent ?? 30,
    },
    counts: {
      totalActiveEquipment,
      availableEquipmentCount,
      unavailableEquipmentCount,
      archivedEquipmentCount,
      totalPackages,
      activePackagesCount,
    },
    kycStatus: {
      approvalStatus: vendor.approvalStatus,
      detailsSubmitted: hasKycDetails,
      documentCount: kycDocumentCount,
      submittedAt: kyc?.submittedAt ?? null,
    },
    inventoryWarnings,
    recentCatalogueChanges:
      recentAudits.length > 0
        ? recentAudits
        : [
            ...recentEquipment.map((e) => ({
              action: e.isDeleted ? 'EQUIPMENT_ARCHIVED' : 'EQUIPMENT_CATALOGUE',
              entityType: 'Equipment',
              entityId: e._id.toString(),
              label: e.name,
              createdAt: e.updatedAt,
            })),
            ...recentPackages.map((p) => ({
              action: p.isDeleted ? 'PACKAGE_ARCHIVED' : 'PACKAGE_CATALOGUE',
              entityType: 'EventPackage',
              entityId: p._id.toString(),
              label: p.name,
              createdAt: p.updatedAt,
            })),
          ],
  };
}

export async function updateVendorBusinessProfile(
  vendor: VendorDoc,
  input: Record<string, unknown>,
  meta: ActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const dbVendor = await VendorModel.findById(vendor._id).session(session);
    if (!dbVendor) {
      throw new NotFoundError('Vendor profile not found', 'VENDOR_NOT_FOUND');
    }

    const beforeState = {
      businessName: dbVendor.businessName,
      serviceRadiusKm: dbVendor.serviceRadiusKm,
      timezone: dbVendor.timezone,
    };

    if (typeof input.businessName === 'string') dbVendor.businessName = input.businessName;
    if (typeof input.ownerName === 'string') dbVendor.ownerName = input.ownerName;
    if (typeof input.description === 'string') dbVendor.description = input.description;
    if (typeof input.contactEmail === 'string') dbVendor.contactEmail = input.contactEmail;
    if (typeof input.contactPhone === 'string') dbVendor.contactPhone = input.contactPhone;
    if (typeof input.timezone === 'string') dbVendor.timezone = input.timezone;
    if (typeof input.serviceRadiusKm === 'number') dbVendor.serviceRadiusKm = input.serviceRadiusKm;

    if ('logo' in input) {
      dbVendor.logo = (input.logo as VendorDoc['logo']) ?? undefined;
    }
    if (Array.isArray(input.bannerImages)) {
      dbVendor.bannerImages = input.bannerImages as VendorDoc['bannerImages'];
    }
    if (input.address && typeof input.address === 'object') {
      dbVendor.address = input.address as VendorDoc['address'];
    }
    if (Array.isArray(input.coordinates) && input.coordinates.length === 2) {
      dbVendor.location = {
        type: 'Point',
        coordinates: [Number(input.coordinates[0]), Number(input.coordinates[1])],
      };
    }
    if (input.operatingHours && typeof input.operatingHours === 'object') {
      dbVendor.operatingHours = input.operatingHours as VendorDoc['operatingHours'];
    }
    if (input.policies && typeof input.policies === 'object') {
      dbVendor.policies = input.policies as VendorDoc['policies'];
    }
    if (input.pricingConfig && typeof input.pricingConfig === 'object') {
      const incomingPricing = input.pricingConfig as Record<string, unknown>;
      if (typeof incomingPricing.baseDeliveryFeePaise === 'number') {
        dbVendor.pricingConfig.baseDeliveryFeePaise = incomingPricing.baseDeliveryFeePaise;
      }
      if (typeof incomingPricing.perKmDeliveryFeePaise === 'number') {
        dbVendor.pricingConfig.perKmDeliveryFeePaise = incomingPricing.perKmDeliveryFeePaise;
      }
      if (typeof incomingPricing.defaultInstallationFeePaise === 'number') {
        dbVendor.pricingConfig.defaultInstallationFeePaise =
          incomingPricing.defaultInstallationFeePaise;
      }
      if (typeof incomingPricing.advancePaymentPercent === 'number') {
        dbVendor.pricingConfig.advancePaymentPercent = incomingPricing.advancePaymentPercent;
      }
      if (typeof incomingPricing.gstRegistered === 'boolean') {
        dbVendor.pricingConfig.gstRegistered = incomingPricing.gstRegistered;
      }
    }

    await dbVendor.save({ session });

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'VENDOR_PROFILE_UPDATED',
      entityType: 'Vendor',
      entityId: dbVendor._id.toString(),
      beforeState,
      afterState: {
        businessName: dbVendor.businessName,
        serviceRadiusKm: dbVendor.serviceRadiusKm,
        timezone: dbVendor.timezone,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return dbVendor.toJSON();
  });
}

export async function listVendorEquipment(
  vendor: VendorDoc,
  query: {
    q?: string;
    categoryId?: string;
    status: 'active' | 'unavailable' | 'archived' | 'all';
    sort: 'newest' | 'name' | 'rate_asc' | 'rate_desc' | 'stock_asc';
    page: number;
    limit: number;
  },
) {
  const filter: Record<string, unknown> = { vendorId: vendor._id };

  if (query.status === 'active') {
    filter.isDeleted = false;
    filter.isAvailable = true;
  } else if (query.status === 'unavailable') {
    filter.isDeleted = false;
    filter.isAvailable = false;
  } else if (query.status === 'archived') {
    filter.isDeleted = true;
  }

  if (query.categoryId) {
    filter.categoryId = new Types.ObjectId(query.categoryId);
  }
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: rx }, { description: rx }];
  }

  const sortMap: Record<typeof query.sort, Record<string, 1 | -1>> = {
    newest: { updatedAt: -1 },
    name: { name: 1 },
    rate_asc: { dailyRatePaise: 1 },
    rate_desc: { dailyRatePaise: -1 },
    stock_asc: { totalQuantity: 1 },
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    EquipmentModel.find(filter)
      .populate('categoryId', 'name slug')
      .sort(sortMap[query.sort])
      .skip(skip)
      .limit(query.limit)
      .lean(),
    EquipmentModel.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getVendorEquipmentById(vendor: VendorDoc, equipmentId: string) {
  const eq = await EquipmentModel.findById(equipmentId).populate('categoryId', 'name slug');
  if (!eq) {
    throw new NotFoundError('Equipment item not found', 'EQUIPMENT_NOT_FOUND');
  }
  if (eq.vendorId.toString() !== vendor._id.toString()) {
    await recordAuditLog({
      actorId: vendor.userId,
      actorRole: 'VENDOR',
      action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
      entityType: 'Equipment',
      entityId: equipmentId,
      metadata: { ownVendorId: vendor._id.toString(), ownerVendorId: eq.vendorId.toString() },
    });
    throw new ForbiddenError(
      'Cross-vendor equipment access denied',
      'VENDOR_TENANT_ISOLATION_VIOLATION',
    );
  }
  return eq.toJSON();
}

export async function createVendorEquipment(
  vendor: VendorDoc,
  input: {
    categoryId: string;
    name: string;
    description: string;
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
    isAvailable: boolean;
  },
  meta: ActorMeta,
) {
  const category = await CategoryModel.findOne({ _id: input.categoryId, isActive: true });
  if (!category) {
    throw new BadRequestError(
      'Selected equipment category does not exist or is inactive',
      'INVALID_CATEGORY',
    );
  }

  return runWithRetryTransaction(async (session) => {
    const [created] = await EquipmentModel.create(
      [
        {
          vendorId: vendor._id,
          categoryId: category._id,
          name: input.name,
          slug: generateItemSlug(input.name),
          description: input.description,
          specifications: input.specifications,
          images: input.images,
          totalQuantity: input.totalQuantity,
          stockGuardRevision: 0,
          dailyRatePaise: input.dailyRatePaise,
          securityDepositPaise: input.securityDepositPaise,
          installationChargePaise: input.installationChargePaise,
          setupBufferDays: input.setupBufferDays,
          pickupBufferDays: input.pickupBufferDays,
          minOrderQuantity: input.minOrderQuantity,
          unitLabel: input.unitLabel,
          isAvailable: input.isAvailable,
          isDeleted: false,
        },
      ],
      { session },
    );

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'EQUIPMENT_CREATED',
      entityType: 'Equipment',
      entityId: created._id.toString(),
      afterState: {
        name: created.name,
        totalQuantity: created.totalQuantity,
        dailyRatePaise: created.dailyRatePaise,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return created.toJSON();
  });
}

export async function updateVendorEquipment(
  vendor: VendorDoc,
  equipmentId: string,
  input: Record<string, unknown>,
  meta: ActorMeta,
) {
  if (typeof input.categoryId === 'string') {
    const category = await CategoryModel.findOne({ _id: input.categoryId, isActive: true });
    if (!category) {
      throw new BadRequestError('Selected equipment category is invalid', 'INVALID_CATEGORY');
    }
  }

  return runWithRetryTransaction(async (session) => {
    const eq = await EquipmentModel.findById(equipmentId).session(session);
    if (!eq) {
      throw new NotFoundError('Equipment not found', 'EQUIPMENT_NOT_FOUND');
    }

    if (eq.vendorId.toString() !== vendor._id.toString()) {
      await recordAuditLog({
        actorId: meta.userId,
        actorRole: 'VENDOR',
        action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
        entityType: 'Equipment',
        entityId: equipmentId,
        metadata: { ownVendorId: vendor._id.toString(), ownerVendorId: eq.vendorId.toString() },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
      throw new ForbiddenError(
        'Cross-vendor equipment modification denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    if (eq.isDeleted) {
      throw new ConflictError('Archived equipment cannot be modified', 'EQUIPMENT_ARCHIVED');
    }

    const beforeState = {
      name: eq.name,
      totalQuantity: eq.totalQuantity,
      dailyRatePaise: eq.dailyRatePaise,
      isAvailable: eq.isAvailable,
    };

    const nextTotalQty =
      typeof input.totalQuantity === 'number' ? input.totalQuantity : eq.totalQuantity;
    const nextMinOrderQty =
      typeof input.minOrderQuantity === 'number' ? input.minOrderQuantity : eq.minOrderQuantity;

    if (nextTotalQty > 0 && nextMinOrderQty > nextTotalQty) {
      throw new BadRequestError(
        'Minimum order quantity cannot exceed total stock quantity.',
        'INVALID_MIN_ORDER_QUANTITY',
      );
    }

    // Touch shared transactional stockGuardRevision so concurrent allocations & stock reductions serialize cleanly
    await EquipmentModel.findOneAndUpdate(
      { _id: eq._id, vendorId: vendor._id, isDeleted: false },
      { $inc: { stockGuardRevision: 1 } },
      { session, new: true },
    );

    if (nextTotalQty < eq.totalQuantity) {
      const todayTz = getTodayInTimezone(vendor.timezone || 'Asia/Kolkata');
      const now = new Date();

      const [futureAllocations, staleExpiredHolds] = await Promise.all([
        InventoryAllocationModel.find({
          equipmentId: eq._id,
          allocationDate: { $gte: todayTz },
        }).session(session),
        InventoryHoldModel.find({
          status: 'ACTIVE',
          expiresAt: { $lte: now },
          'allocatedItems.equipmentId': eq._id,
        })
          .select('allocatedItems')
          .session(session),
      ]);

      const staleByDate = new Map<string, number>();
      for (const hold of staleExpiredHolds) {
        for (const item of hold.allocatedItems) {
          if (item.equipmentId.toString() === eq._id.toString()) {
            for (const d of item.allocationDates) {
              staleByDate.set(d, (staleByDate.get(d) ?? 0) + item.aggregatedQuantity);
            }
          }
        }
      }

      for (const alloc of futureAllocations) {
        const staleQty = staleByDate.get(alloc.allocationDate) ?? 0;
        const effectiveHeld = Math.max(0, alloc.heldQuantity - staleQty);
        const effectiveReserved = alloc.confirmedQuantity + effectiveHeld;

        if (effectiveReserved > nextTotalQty) {
          throw new ConflictError(
            `Cannot reduce stock to ${nextTotalQty}: ${alloc.allocationDate} has ${effectiveReserved} reserved unit(s) (${alloc.confirmedQuantity} confirmed, ${effectiveHeld} active holds).`,
            'STOCK_BELOW_RESERVED',
            {
              allocationDate: alloc.allocationDate,
              confirmedQuantity: alloc.confirmedQuantity,
              activeHeldQuantity: effectiveHeld,
              requestedTotalQuantity: nextTotalQty,
            },
          );
        }
      }
    }

    if (typeof input.categoryId === 'string') eq.categoryId = new Types.ObjectId(input.categoryId);
    if (typeof input.name === 'string') eq.name = input.name;
    if (typeof input.description === 'string') eq.description = input.description;
    if (Array.isArray(input.specifications)) {
      eq.specifications = input.specifications as EquipmentDoc['specifications'];
    }
    if (Array.isArray(input.images)) {
      eq.images = input.images as EquipmentDoc['images'];
    }
    if (typeof input.totalQuantity === 'number') eq.totalQuantity = input.totalQuantity;
    if (typeof input.dailyRatePaise === 'number') eq.dailyRatePaise = input.dailyRatePaise;
    if (typeof input.securityDepositPaise === 'number') {
      eq.securityDepositPaise = input.securityDepositPaise;
    }
    if (typeof input.installationChargePaise === 'number') {
      eq.installationChargePaise = input.installationChargePaise;
    }
    if (typeof input.setupBufferDays === 'number') eq.setupBufferDays = input.setupBufferDays;
    if (typeof input.pickupBufferDays === 'number') eq.pickupBufferDays = input.pickupBufferDays;
    if (typeof input.minOrderQuantity === 'number') eq.minOrderQuantity = input.minOrderQuantity;
    if (typeof input.unitLabel === 'string') eq.unitLabel = input.unitLabel;
    if (typeof input.isAvailable === 'boolean') eq.isAvailable = input.isAvailable;

    eq.stockGuardRevision += 1;
    await eq.save({ session });

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'EQUIPMENT_UPDATED',
      entityType: 'Equipment',
      entityId: eq._id.toString(),
      beforeState,
      afterState: {
        name: eq.name,
        totalQuantity: eq.totalQuantity,
        dailyRatePaise: eq.dailyRatePaise,
        isAvailable: eq.isAvailable,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return eq.toJSON();
  });
}

export async function archiveVendorEquipment(
  vendor: VendorDoc,
  equipmentId: string,
  meta: ActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const eq = await EquipmentModel.findById(equipmentId).session(session);
    if (!eq) {
      throw new NotFoundError('Equipment not found', 'EQUIPMENT_NOT_FOUND');
    }

    if (eq.vendorId.toString() !== vendor._id.toString()) {
      await recordAuditLog({
        actorId: meta.userId,
        actorRole: 'VENDOR',
        action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
        entityType: 'Equipment',
        entityId: equipmentId,
        metadata: { ownVendorId: vendor._id.toString(), ownerVendorId: eq.vendorId.toString() },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
      throw new ForbiddenError(
        'Cross-vendor equipment archival denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    if (eq.isDeleted) {
      return eq.toJSON();
    }

    const todayTz = getTodayInTimezone(vendor.timezone || 'Asia/Kolkata');
    const now = new Date();

    const [activeHold, futureAllocations, staleExpiredHolds, referencingPackage] =
      await Promise.all([
        InventoryHoldModel.findOne({
          status: 'ACTIVE',
          expiresAt: { $gt: now },
          'allocatedItems.equipmentId': eq._id,
        }).session(session),
        InventoryAllocationModel.find({
          equipmentId: eq._id,
          allocationDate: { $gte: todayTz },
        }).session(session),
        InventoryHoldModel.find({
          status: 'ACTIVE',
          expiresAt: { $lte: now },
          'allocatedItems.equipmentId': eq._id,
        })
          .select('allocatedItems')
          .session(session),
        EventPackageModel.findOne({
          vendorId: vendor._id,
          isDeleted: false,
          'items.equipmentId': eq._id,
        })
          .select('_id name')
          .session(session),
      ]);

    if (activeHold) {
      throw new ConflictError(
        'Cannot archive equipment while an active checkout hold exists.',
        'EQUIPMENT_HAS_ACTIVE_RESERVATIONS',
      );
    }

    const staleByDate = new Map<string, number>();
    for (const hold of staleExpiredHolds) {
      for (const item of hold.allocatedItems) {
        if (item.equipmentId.toString() === eq._id.toString()) {
          for (const d of item.allocationDates) {
            staleByDate.set(d, (staleByDate.get(d) ?? 0) + item.aggregatedQuantity);
          }
        }
      }
    }

    const hasFutureReservation = futureAllocations.some((alloc) => {
      const effectiveHeld = Math.max(
        0,
        alloc.heldQuantity - (staleByDate.get(alloc.allocationDate) ?? 0),
      );
      return alloc.confirmedQuantity + effectiveHeld > 0;
    });

    if (hasFutureReservation) {
      throw new ConflictError(
        'Cannot archive equipment while future confirmed bookings or active holds exist.',
        'EQUIPMENT_HAS_ACTIVE_RESERVATIONS',
      );
    }

    if (referencingPackage) {
      throw new ConflictError(
        `Cannot archive equipment referenced by active package "${referencingPackage.name}". Update or archive the package first.`,
        'EQUIPMENT_IN_ACTIVE_PACKAGE',
      );
    }

    eq.isDeleted = true;
    eq.isAvailable = false;
    eq.archivedAt = now;
    eq.stockGuardRevision += 1;
    await eq.save({ session });

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'EQUIPMENT_ARCHIVED',
      entityType: 'Equipment',
      entityId: eq._id.toString(),
      beforeState: { isDeleted: false, isAvailable: true },
      afterState: { isDeleted: true, isAvailable: false },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return eq.toJSON();
  });
}

async function normalizeAndValidatePackageItems(
  vendor: VendorDoc,
  rawItems: Array<{ equipmentId: string; quantity: number }>,
  meta: ActorMeta,
  session?: Parameters<typeof runWithRetryTransaction>[0] extends (s: infer S) => unknown
    ? S
    : never,
): Promise<Array<{ equipmentId: Types.ObjectId; quantity: number }>> {
  // Aggregate duplicate SKUs before validation or saving
  const aggregated = new Map<string, number>();
  for (const row of rawItems) {
    if (!Number.isSafeInteger(row.quantity) || row.quantity < 1) {
      throw new BadRequestError('Package equipment quantities must be positive integers');
    }
    aggregated.set(row.equipmentId, (aggregated.get(row.equipmentId) ?? 0) + row.quantity);
  }

  const equipmentIds = Array.from(aggregated.keys()).map((id) => new Types.ObjectId(id));
  const query = EquipmentModel.find({ _id: { $in: equipmentIds }, isDeleted: false });
  if (session) query.session(session);
  const foundEquipment = await query;

  if (foundEquipment.length !== equipmentIds.length) {
    throw new BadRequestError(
      'One or more equipment items do not exist or have been archived',
      'INVALID_PACKAGE_EQUIPMENT',
    );
  }

  for (const eq of foundEquipment) {
    if (eq.vendorId.toString() !== vendor._id.toString()) {
      await recordAuditLog({
        actorId: meta.userId,
        actorRole: 'VENDOR',
        action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
        entityType: 'EventPackage',
        entityId: eq._id.toString(),
        metadata: { ownVendorId: vendor._id.toString(), equipmentOwnerId: eq.vendorId.toString() },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
      throw new ForbiddenError(
        'Cannot include equipment owned by another vendor in your package',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    const reqQty = aggregated.get(eq._id.toString())!;
    if (reqQty > eq.totalQuantity) {
      throw new BadRequestError(
        `Package quantity (${reqQty}) for "${eq.name}" exceeds total shop stock (${eq.totalQuantity}).`,
        'PACKAGE_QTY_EXCEEDS_STOCK',
      );
    }
  }

  return Array.from(aggregated.entries()).map(([equipmentId, quantity]) => ({
    equipmentId: new Types.ObjectId(equipmentId),
    quantity,
  }));
}

export async function listVendorPackages(
  vendor: VendorDoc,
  query: {
    q?: string;
    status: 'active' | 'inactive' | 'archived' | 'all';
    page: number;
    limit: number;
  },
) {
  const filter: Record<string, unknown> = { vendorId: vendor._id };
  if (query.status === 'active') {
    filter.isDeleted = false;
    filter.isActive = true;
  } else if (query.status === 'inactive') {
    filter.isDeleted = false;
    filter.isActive = false;
  } else if (query.status === 'archived') {
    filter.isDeleted = true;
  }

  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: rx }, { eventType: rx }, { description: rx }];
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    EventPackageModel.find(filter)
      .populate(
        'items.equipmentId',
        'name totalQuantity dailyRatePaise unitLabel setupBufferDays pickupBufferDays isAvailable isDeleted',
      )
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    EventPackageModel.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function createVendorPackage(
  vendor: VendorDoc,
  input: {
    name: string;
    description: string;
    eventType: string;
    guestCapacity: number;
    images: Array<{ publicId: string; url: string }>;
    items: Array<{ equipmentId: string; quantity: number }>;
    packageDailyRatePaise: number;
    installationChargePaise: number;
    securityDepositPaise: number;
    setupBufferDays: number;
    pickupBufferDays: number;
    isActive: boolean;
  },
  meta: ActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const normalizedItems = await normalizeAndValidatePackageItems(
      vendor,
      input.items,
      meta,
      session,
    );

    const [created] = await EventPackageModel.create(
      [
        {
          vendorId: vendor._id,
          name: input.name,
          description: input.description,
          eventType: input.eventType,
          guestCapacity: input.guestCapacity,
          images: input.images,
          items: normalizedItems,
          packageDailyRatePaise: input.packageDailyRatePaise,
          installationChargePaise: input.installationChargePaise,
          securityDepositPaise: input.securityDepositPaise,
          setupBufferDays: input.setupBufferDays,
          pickupBufferDays: input.pickupBufferDays,
          isActive: input.isActive,
          isDeleted: false,
        },
      ],
      { session },
    );

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'PACKAGE_CREATED',
      entityType: 'EventPackage',
      entityId: created._id.toString(),
      afterState: {
        name: created.name,
        itemCount: normalizedItems.length,
        packageDailyRatePaise: created.packageDailyRatePaise,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return created.toJSON();
  });
}

export async function updateVendorPackage(
  vendor: VendorDoc,
  packageId: string,
  input: Record<string, unknown>,
  meta: ActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const pkg = await EventPackageModel.findById(packageId).session(session);
    if (!pkg) {
      throw new NotFoundError('Event package not found', 'PACKAGE_NOT_FOUND');
    }

    if (pkg.vendorId.toString() !== vendor._id.toString()) {
      await recordAuditLog({
        actorId: meta.userId,
        actorRole: 'VENDOR',
        action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
        entityType: 'EventPackage',
        entityId: packageId,
        metadata: { ownVendorId: vendor._id.toString(), ownerVendorId: pkg.vendorId.toString() },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
      throw new ForbiddenError(
        'Cross-vendor package modification denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    if (pkg.isDeleted) {
      throw new ConflictError('Archived package cannot be modified', 'PACKAGE_ARCHIVED');
    }

    const beforeState = {
      name: pkg.name,
      isActive: pkg.isActive,
      packageDailyRatePaise: pkg.packageDailyRatePaise,
    };

    if (Array.isArray(input.items)) {
      pkg.items = await normalizeAndValidatePackageItems(
        vendor,
        input.items as Array<{ equipmentId: string; quantity: number }>,
        meta,
        session,
      );
    }

    if (typeof input.name === 'string') pkg.name = input.name;
    if (typeof input.description === 'string') pkg.description = input.description;
    if (typeof input.eventType === 'string') pkg.eventType = input.eventType;
    if (typeof input.guestCapacity === 'number') pkg.guestCapacity = input.guestCapacity;
    if (Array.isArray(input.images))
      pkg.images = input.images as Array<{ publicId: string; url: string }>;
    if (typeof input.packageDailyRatePaise === 'number') {
      pkg.packageDailyRatePaise = input.packageDailyRatePaise;
    }
    if (typeof input.installationChargePaise === 'number') {
      pkg.installationChargePaise = input.installationChargePaise;
    }
    if (typeof input.securityDepositPaise === 'number') {
      pkg.securityDepositPaise = input.securityDepositPaise;
    }
    if (typeof input.setupBufferDays === 'number') pkg.setupBufferDays = input.setupBufferDays;
    if (typeof input.pickupBufferDays === 'number') pkg.pickupBufferDays = input.pickupBufferDays;
    if (typeof input.isActive === 'boolean') pkg.isActive = input.isActive;

    await pkg.save({ session });

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'PACKAGE_UPDATED',
      entityType: 'EventPackage',
      entityId: pkg._id.toString(),
      beforeState,
      afterState: {
        name: pkg.name,
        isActive: pkg.isActive,
        packageDailyRatePaise: pkg.packageDailyRatePaise,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return pkg.toJSON();
  });
}

export async function archiveVendorPackage(vendor: VendorDoc, packageId: string, meta: ActorMeta) {
  return runWithRetryTransaction(async (session) => {
    const pkg = await EventPackageModel.findById(packageId).session(session);
    if (!pkg) {
      throw new NotFoundError('Event package not found', 'PACKAGE_NOT_FOUND');
    }

    if (pkg.vendorId.toString() !== vendor._id.toString()) {
      await recordAuditLog({
        actorId: meta.userId,
        actorRole: 'VENDOR',
        action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
        entityType: 'EventPackage',
        entityId: packageId,
        metadata: { ownVendorId: vendor._id.toString(), ownerVendorId: pkg.vendorId.toString() },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
      throw new ForbiddenError(
        'Cross-vendor package archival denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    if (!pkg.isDeleted) {
      pkg.isDeleted = true;
      pkg.isActive = false;
      pkg.archivedAt = new Date();
      await pkg.save({ session });

      await recordAuditLog({
        actorId: meta.userId,
        actorRole: 'VENDOR',
        action: 'PACKAGE_ARCHIVED',
        entityType: 'EventPackage',
        entityId: pkg._id.toString(),
        beforeState: { isDeleted: false },
        afterState: { isDeleted: true, isActive: false },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        requestId: meta.requestId,
        session,
      });
    }

    return pkg.toJSON();
  });
}

/**
 * Reuses computeBatchAvailability from inventoryRead.service.ts with max(itemBuffer, pkgBuffer).
 */
export async function getVendorPackageAvailability(
  vendor: VendorDoc,
  packageId: string,
  params: { startDate: string; endDate: string; quantity: number },
) {
  const pkg = await EventPackageModel.findById(packageId).lean();
  if (!pkg || pkg.isDeleted) {
    throw new NotFoundError('Event package not found', 'PACKAGE_NOT_FOUND');
  }
  if (pkg.vendorId.toString() !== vendor._id.toString()) {
    throw new ForbiddenError(
      'Cross-vendor package access denied',
      'VENDOR_TENANT_ISOLATION_VIOLATION',
    );
  }

  const vendorTimezone = vendor.timezone || 'Asia/Kolkata';
  const config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean();
  const { rentalDays } = validateBookingDateWindow({
    eventStartDate: params.startDate,
    eventEndDate: params.endDate,
    vendorTimezone,
    maxBookingDurationDays: config?.maxBookingDurationDays ?? 30,
    maxAdvanceBookingDays: config?.maxAdvanceBookingDays ?? 365,
  });

  const eqIds = pkg.items.map((i) => i.equipmentId);
  const equipmentDocs = await EquipmentModel.find({
    _id: { $in: eqIds },
    vendorId: vendor._id,
  }).lean();
  const eqMap = new Map(equipmentDocs.map((e) => [e._id.toString(), e]));

  const virtualItems = pkg.items
    .map((line) => {
      const eq = eqMap.get(line.equipmentId.toString());
      if (!eq) return null;
      return {
        _id: eq._id,
        totalQuantity: eq.totalQuantity,
        minOrderQuantity: eq.minOrderQuantity,
        isAvailable: eq.isAvailable && !eq.isDeleted,
        isDeleted: eq.isDeleted,
        setupBufferDays: Math.max(eq.setupBufferDays, pkg.setupBufferDays),
        pickupBufferDays: Math.max(eq.pickupBufferDays, pkg.pickupBufferDays),
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const batch = await computeBatchAvailability({
    items: virtualItems,
    vendorTimezone,
    startDate: params.startDate,
    endDate: params.endDate,
  });

  let availablePackages = pkg.items.length > 0 ? Number.MAX_SAFE_INTEGER : 0;
  let bottleneckItem: {
    equipmentId: string;
    name: string;
    availableUnits: number;
    requiredPerPackage: number;
  } | null = null;

  const itemBreakdown = pkg.items.map((line) => {
    const eqId = line.equipmentId.toString();
    const eq = eqMap.get(eqId);
    const avail = batch.get(eqId);
    const availableUnits = avail?.availableQuantity ?? 0;
    const possiblePackages = Math.floor(availableUnits / line.quantity);
    if (possiblePackages < availablePackages) {
      availablePackages = possiblePackages;
      bottleneckItem = {
        equipmentId: eqId,
        name: eq?.name || 'Equipment',
        availableUnits,
        requiredPerPackage: line.quantity,
      };
    }

    return {
      equipmentId: eqId,
      name: eq?.name || 'Equipment',
      requiredPerPackage: line.quantity,
      availableUnits,
      possiblePackages,
      allocationStartDate: avail?.allocationStartDate ?? params.startDate,
      allocationEndDate: avail?.allocationEndDate ?? params.endDate,
    };
  });

  const finalAvailable = Math.max(0, availablePackages);
  return {
    packageId: pkg._id.toString(),
    packageName: pkg.name,
    vendorTimezone,
    rentalDays,
    requestedQuantity: params.quantity,
    availablePackageQuantity: finalAvailable,
    isAvailable: pkg.isActive && finalAvailable >= params.quantity,
    bottleneckItem,
    itemBreakdown,
    informational: true,
  };
}

export async function getVendorInventoryCalendar(
  vendor: VendorDoc,
  query: {
    month?: string;
    startDate?: string;
    endDate?: string;
    equipmentId?: string;
  },
) {
  const vendorTimezone = vendor.timezone || 'Asia/Kolkata';
  let startDate: string;
  let endDate: string;

  if (query.startDate && query.endDate) {
    assertValidCalendarDate(query.startDate);
    assertValidCalendarDate(query.endDate);
    const diff = diffCalendarDays(query.startDate, query.endDate);
    if (diff < 0 || diff > 45) {
      throw new BadRequestError('Calendar date span must be between 1 and 46 days.');
    }
    startDate = query.startDate;
    endDate = query.endDate;
  } else {
    const monthStr = query.month || getTodayInTimezone(vendorTimezone).slice(0, 7);
    const [yrStr, moStr] = monthStr.split('-');
    const year = Number(yrStr);
    const month = Number(moStr);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    startDate = `${yrStr}-${moStr}-01`;
    endDate = `${yrStr}-${moStr}-${String(daysInMonth).padStart(2, '0')}`;
  }

  const dates = enumerateCalendarDates(startDate, endDate);

  if (query.equipmentId) {
    const check = await EquipmentModel.findById(query.equipmentId)
      .select('vendorId isDeleted')
      .lean();
    if (!check || check.isDeleted) {
      throw new NotFoundError('Equipment not found', 'EQUIPMENT_NOT_FOUND');
    }
    if (check.vendorId.toString() !== vendor._id.toString()) {
      throw new ForbiddenError(
        'Cross-vendor calendar access denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }
  }

  const equipmentList = await EquipmentModel.find({
    vendorId: vendor._id,
    isDeleted: false,
    ...(query.equipmentId ? { _id: new Types.ObjectId(query.equipmentId) } : {}),
  })
    .sort({ name: 1 })
    .select(
      '_id name totalQuantity setupBufferDays pickupBufferDays minOrderQuantity isAvailable unitLabel',
    )
    .lean();

  const eqIds = equipmentList.map((e) => e._id);
  const now = new Date();

  const [allocations, staleExpiredHolds] = await Promise.all([
    InventoryAllocationModel.find({
      vendorId: vendor._id,
      equipmentId: { $in: eqIds },
      allocationDate: { $in: dates },
    }).lean(),
    InventoryHoldModel.find({
      vendorId: vendor._id,
      status: 'ACTIVE',
      expiresAt: { $lte: now },
      'allocatedItems.equipmentId': { $in: eqIds },
    })
      .select('allocatedItems')
      .lean(),
  ]);

  const allocLookup = new Map<string, { confirmed: number; held: number }>();
  for (const a of allocations) {
    allocLookup.set(`${a.equipmentId.toString()}:${a.allocationDate}`, {
      confirmed: a.confirmedQuantity,
      held: a.heldQuantity,
    });
  }

  const staleLookup = new Map<string, number>();
  for (const hold of staleExpiredHolds) {
    for (const item of hold.allocatedItems) {
      const eqKey = item.equipmentId.toString();
      for (const d of item.allocationDates) {
        const k = `${eqKey}:${d}`;
        staleLookup.set(k, (staleLookup.get(k) ?? 0) + item.aggregatedQuantity);
      }
    }
  }

  const items = equipmentList.map((eq) => {
    const eqId = eq._id.toString();
    let hasConflicts = false;

    const days = dates.map((date) => {
      const k = `${eqId}:${date}`;
      const raw = allocLookup.get(k) ?? { confirmed: 0, held: 0 };
      const effectiveHeld = Math.max(0, raw.held - (staleLookup.get(k) ?? 0));
      const reserved = raw.confirmed + effectiveHeld;
      const availableQuantity = Math.max(0, eq.totalQuantity - reserved);
      const utilizationPercent =
        eq.totalQuantity > 0 ? Math.min(100, Math.round((reserved / eq.totalQuantity) * 100)) : 100;

      let status: 'OK' | 'LOW_STOCK' | 'SOLD_OUT' = 'OK';
      if (availableQuantity === 0 || availableQuantity < eq.minOrderQuantity) {
        status = 'SOLD_OUT';
        hasConflicts = true;
      } else if (utilizationPercent >= 75) {
        status = 'LOW_STOCK';
      }

      return {
        date,
        totalQuantity: eq.totalQuantity,
        confirmedQuantity: raw.confirmed,
        heldQuantity: effectiveHeld,
        availableQuantity,
        utilizationPercent,
        status,
      };
    });

    return {
      equipmentId: eqId,
      name: eq.name,
      unitLabel: eq.unitLabel,
      totalQuantity: eq.totalQuantity,
      minOrderQuantity: eq.minOrderQuantity,
      setupBufferDays: eq.setupBufferDays,
      pickupBufferDays: eq.pickupBufferDays,
      isAvailable: eq.isAvailable,
      hasConflicts,
      days,
    };
  });

  return {
    vendorTimezone,
    startDate,
    endDate,
    dates,
    manualBlockedDatesDeferred: true,
    items,
  };
}

export async function uploadVendorMarketplaceMedia(
  vendor: VendorDoc,
  file: Express.Multer.File | undefined,
) {
  if (!file) {
    throw new BadRequestError('Image file is required', 'MISSING_FILE');
  }
  const uploaded = await uploadPublicMarketplaceImage({
    buffer: file.buffer,
    folder: `tentkart/vendors/${vendor._id.toString()}`,
    declaredMime: file.mimetype,
  });
  return {
    publicId: uploaded.publicId,
    url: uploaded.url!,
    mimeType: uploaded.mimeType,
    sizeBytes: uploaded.sizeBytes,
  };
}

export async function getVendorKycSummary(vendor: VendorDoc, session?: ClientSession) {
  const query = VendorModel.findById(vendor._id).select('+kyc approvalStatus rejectionReason');
  if (session) {
    query.session(session);
  }
  const dbVendor = await query.lean();

  if (!dbVendor) {
    throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
  }

  const kyc = dbVendor.kyc;
  const verificationStatus =
    kyc?.verificationStatus || (kyc?.submittedAt ? 'SUBMITTED' : 'NOT_SUBMITTED');
  return {
    approvalStatus: dbVendor.approvalStatus,
    verificationStatus,
    kycRejectionReason: verificationStatus === 'REJECTED' ? kyc?.rejectionReason || '' : '',
    rejectionReason: dbVendor.approvalStatus === 'REJECTED' ? dbVendor.rejectionReason || '' : '',
    businessRegistrationNumber: kyc?.businessRegistrationNumber || '',
    gstin: kyc?.gstin || '',
    panMasked: kyc?.panMasked || '',
    bankAccountName: kyc?.bankAccountName || '',
    bankAccountMasked: kyc?.bankAccountMasked || '',
    ifscCode: kyc?.ifscCode || '',
    submittedAt: kyc?.submittedAt || null,
    reviewedAt: kyc?.reviewedAt || null,
    documents: (kyc?.documents || []).map((doc) => ({
      _id: doc._id.toString(),
      docType: doc.docType,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      deliveryType: doc.deliveryType,
      verified: doc.verified,
      uploadedAt: doc.uploadedAt,
      // Intentionally omit publicId / permanent URLs in KYC list responses
    })),
  };
}

export async function submitVendorKycDetails(
  vendor: VendorDoc,
  input: {
    panNumber: string;
    gstin?: string;
    businessRegistrationNumber: string;
    bankAccountName: string;
    bankAccountNumber: string;
    ifscCode: string;
  },
  meta: ActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const dbVendor = await VendorModel.findById(vendor._id).select('+kyc').session(session);
    if (!dbVendor) {
      throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
    }

    if (dbVendor.approvalStatus === 'SUSPENDED') {
      throw new ForbiddenError(
        'Suspended accounts cannot resubmit KYC details.',
        'VENDOR_SUSPENDED',
      );
    }

    const now = new Date();
    const existingDocs = dbVendor.kyc?.documents || [];

    dbVendor.kyc = {
      verificationStatus: 'SUBMITTED',
      rejectionReason: '',
      reviewedByAdminId: dbVendor.kyc?.reviewedByAdminId ?? null,
      panNumberEncrypted: encryptSensitiveText(input.panNumber),
      panMasked: maskPanNumber(input.panNumber),
      gstin: input.gstin || '',
      businessRegistrationNumber: input.businessRegistrationNumber || '',
      bankAccountName: input.bankAccountName,
      bankAccountNumberEncrypted: encryptSensitiveText(input.bankAccountNumber),
      bankAccountMasked: maskBankAccount(input.bankAccountNumber),
      ifscCode: input.ifscCode,
      submittedAt: now,
      reviewedAt: dbVendor.kyc?.reviewedAt,
      documents: existingDocs,
      kycHistory: dbVendor.kyc?.kycHistory || [],
    };

    // Resubmitting after REJECTED transitions cleanly back to PENDING_APPROVAL (never self-approves)
    if (dbVendor.approvalStatus === 'REJECTED') {
      dbVendor.approvalStatus = 'PENDING_APPROVAL';
      dbVendor.rejectionReason = '';
    }

    dbVendor.markModified('kyc');
    await dbVendor.save({ session });

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'VENDOR_KYC_UPDATED',
      entityType: 'Vendor',
      entityId: dbVendor._id.toString(),
      afterState: {
        panMasked: dbVendor.kyc.panMasked,
        bankAccountMasked: dbVendor.kyc.bankAccountMasked,
        approvalStatus: dbVendor.approvalStatus,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return getVendorKycSummary(dbVendor, session);
  });
}

export async function uploadVendorKycDoc(
  vendor: VendorDoc,
  docType: 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE',
  file: Express.Multer.File | undefined,
  meta: ActorMeta,
) {
  if (!file) {
    throw new BadRequestError('KYC document file is required', 'MISSING_FILE');
  }

  // Strictly private authenticated upload (throws 503 if Cloudinary keys are not configured; never falls back to public!)
  const uploaded = await uploadPrivateKycDocument({
    buffer: file.buffer,
    vendorId: vendor._id.toString(),
    docType,
  });

  return runWithRetryTransaction(async (session) => {
    const dbVendor = await VendorModel.findById(vendor._id).select('+kyc').session(session);
    if (!dbVendor) {
      throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
    }

    if (!dbVendor.kyc) {
      dbVendor.kyc = { documents: [] };
    }

    const filtered = dbVendor.kyc.documents.filter((d) => d.docType !== docType);
    filtered.push({
      _id: new Types.ObjectId(),
      docType,
      originalFilename: file.originalname.slice(0, 180),
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.sizeBytes,
      publicId: uploaded.publicId,
      resourceType: uploaded.resourceType,
      deliveryType: 'authenticated',
      verified: false,
      uploadedAt: new Date(),
    });

    dbVendor.kyc.documents = filtered;
    dbVendor.kyc.verificationStatus = 'SUBMITTED';
    dbVendor.kyc.rejectionReason = '';
    dbVendor.kyc.submittedAt = new Date();
    if (dbVendor.approvalStatus === 'REJECTED') {
      dbVendor.approvalStatus = 'PENDING_APPROVAL';
      dbVendor.rejectionReason = '';
    }
    dbVendor.markModified('kyc');
    await dbVendor.save({ session });

    await recordAuditLog({
      actorId: meta.userId,
      actorRole: 'VENDOR',
      action: 'VENDOR_KYC_DOCUMENT_UPLOADED',
      entityType: 'Vendor',
      entityId: dbVendor._id.toString(),
      metadata: {
        docType,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        deliveryType: 'authenticated',
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return getVendorKycSummary(dbVendor, session);
  });
}

export async function getVendorKycDocSignedUrl(vendor: VendorDoc, docId: string, meta: ActorMeta) {
  const dbVendor = await VendorModel.findById(vendor._id).select('+kyc').lean();
  if (!dbVendor || !dbVendor.kyc) {
    throw new NotFoundError('KYC profile not found', 'KYC_NOT_FOUND');
  }

  const doc = dbVendor.kyc.documents.find((d) => d._id.toString() === docId);
  if (!doc) {
    throw new NotFoundError(
      'KYC document not found for your vendor account',
      'KYC_DOCUMENT_NOT_FOUND',
    );
  }

  const { signedUrl, expiresAtUtc } = generatePrivateKycSignedUrl({
    publicId: doc.publicId,
    resourceType: doc.resourceType,
    ttlSeconds: 60,
  });

  await recordAuditLog({
    actorId: meta.userId,
    actorRole: 'VENDOR',
    action: 'KYC_DOCUMENT_ACCESSED',
    entityType: 'VendorKycDocument',
    entityId: docId,
    metadata: {
      vendorId: vendor._id.toString(),
      docType: doc.docType,
      ttlSeconds: 60,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    requestId: meta.requestId,
  });

  return {
    docId,
    docType: doc.docType,
    signedUrl,
    expiresAtUtc,
    ttlSeconds: 60,
  };
}
