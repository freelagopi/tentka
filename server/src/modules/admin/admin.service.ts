import { Types } from 'mongoose';
import { generatePrivateKycSignedUrl } from '../../config/cloudinary';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/AppError';
import { runWithRetryTransaction } from '../../utils/transaction';
import { AuditLogModel } from '../audit/audit.model';
import { listAuditLogs, recordAuditLog } from '../audit/audit.service';
import { CategoryModel } from '../categories/category.model';
import { EquipmentModel } from '../equipment/equipment.model';
import { EventPackageModel } from '../packages/eventPackage.model';
import { PlatformConfigModel } from '../platformConfig/platformConfig.model';
import { UserModel } from '../users/user.model';
import { KycVerificationStatus, VendorApprovalStatus, VendorModel } from '../vendors/vendor.model';

export interface AdminActorMeta {
  adminUserId: string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

const VALID_VENDOR_TRANSITIONS: Record<VendorApprovalStatus, VendorApprovalStatus[]> = {
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'SUSPENDED'],
  REJECTED: ['APPROVED', 'SUSPENDED', 'PENDING_APPROVAL'],
  APPROVED: ['SUSPENDED'],
  SUSPENDED: ['APPROVED', 'PENDING_APPROVAL'],
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAdminSafeKycSummary(vendor: {
  approvalStatus: VendorApprovalStatus;
  rejectionReason?: string;
  kyc?: {
    verificationStatus?: KycVerificationStatus;
    rejectionReason?: string;
    reviewedByAdminId?: Types.ObjectId | null;
    panNumberEncrypted?: string;
    panMasked?: string;
    gstin?: string;
    businessRegistrationNumber?: string;
    bankAccountName?: string;
    bankAccountNumberEncrypted?: string;
    bankAccountMasked?: string;
    ifscCode?: string;
    submittedAt?: Date;
    reviewedAt?: Date;
    documents?: Array<{
      _id: Types.ObjectId;
      docType: 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE';
      originalFilename: string;
      mimeType: string;
      sizeBytes: number;
      deliveryType: 'authenticated';
      verified: boolean;
      uploadedAt: Date;
    }>;
    kycHistory?: Array<{
      decision: 'VERIFIED' | 'REJECTED';
      reason: string;
      adminId: Types.ObjectId;
      decidedAt: Date;
    }>;
  };
}) {
  const kyc = vendor.kyc;
  const verificationStatus: KycVerificationStatus =
    kyc?.verificationStatus || (kyc?.submittedAt ? 'SUBMITTED' : 'NOT_SUBMITTED');
  const docs = kyc?.documents || [];
  const docTypes = new Set(docs.map((d) => d.docType));
  const hasRequiredFields = Boolean(
    kyc?.panNumberEncrypted && kyc?.bankAccountNumberEncrypted && kyc?.ifscCode,
  );
  const hasRequiredDocuments = docTypes.has('PAN') && docTypes.has('BANK_PROOF');

  return {
    verificationStatus,
    rejectionReason: verificationStatus === 'REJECTED' ? kyc?.rejectionReason || '' : '',
    reviewedByAdminId: kyc?.reviewedByAdminId ? kyc.reviewedByAdminId.toString() : null,
    reviewedAt: kyc?.reviewedAt ?? null,
    submittedAt: kyc?.submittedAt ?? null,
    businessRegistrationNumber: kyc?.businessRegistrationNumber || '',
    gstin: kyc?.gstin || '',
    panMasked: kyc?.panMasked || '',
    bankAccountName: kyc?.bankAccountName || '',
    bankAccountMasked: kyc?.bankAccountMasked || '',
    ifscCode: kyc?.ifscCode || '',
    hasRequiredFields,
    hasRequiredDocuments,
    isEligibleForVerification: hasRequiredFields && hasRequiredDocuments,
    documents: docs.map((d) => ({
      _id: d._id.toString(),
      docType: d.docType,
      originalFilename: d.originalFilename,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      deliveryType: d.deliveryType,
      verified: d.verified,
      uploadedAt: d.uploadedAt,
      // Explicitly omit publicId / permanent URLs
    })),
    kycHistory: (kyc?.kycHistory || []).map((entry) => ({
      decision: entry.decision,
      reason: entry.reason,
      adminId: entry.adminId.toString(),
      decidedAt: entry.decidedAt,
    })),
  };
}

export async function getAdminAnalyticsOverview(params: { startDate?: string; endDate?: string }) {
  const endDt = params.endDate ? new Date(`${params.endDate}T23:59:59.999Z`) : new Date();
  const startDt = params.startDate
    ? new Date(`${params.startDate}T00:00:00.000Z`)
    : new Date(endDt.getTime() - 29 * 86_400_000);

  const [
    totalCustomers,
    activeCustomers,
    suspendedCustomers,
    totalVendors,
    approvedVendors,
    pendingApprovalVendors,
    rejectedVendors,
    suspendedVendors,
    pendingKycSubmissions,
    verifiedKycCount,
    rejectedKycCount,
    totalActiveEquipment,
    totalActivePackages,
    customerTrendRaw,
    vendorTrendRaw,
    recentAuditLogs,
    configDoc,
  ] = await Promise.all([
    UserModel.countDocuments({ role: 'CUSTOMER' }),
    UserModel.countDocuments({ role: 'CUSTOMER', isActive: true }),
    UserModel.countDocuments({ role: 'CUSTOMER', isActive: false }),
    VendorModel.countDocuments({}),
    VendorModel.countDocuments({ approvalStatus: 'APPROVED', isActive: true }),
    VendorModel.countDocuments({ approvalStatus: 'PENDING_APPROVAL' }),
    VendorModel.countDocuments({ approvalStatus: 'REJECTED' }),
    VendorModel.countDocuments({ $or: [{ approvalStatus: 'SUSPENDED' }, { isActive: false }] }),
    VendorModel.countDocuments({
      $or: [
        { 'kyc.verificationStatus': 'SUBMITTED' },
        { 'kyc.verificationStatus': { $exists: false }, 'kyc.submittedAt': { $ne: null } },
      ],
    }),
    VendorModel.countDocuments({ 'kyc.verificationStatus': 'VERIFIED' }),
    VendorModel.countDocuments({ 'kyc.verificationStatus': 'REJECTED' }),
    EquipmentModel.countDocuments({ isDeleted: false, isAvailable: true }),
    EventPackageModel.countDocuments({ isDeleted: false, isActive: true }),
    UserModel.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          role: 'CUSTOMER',
          createdAt: { $gte: startDt, $lte: endDt },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    VendorModel.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          createdAt: { $gte: startDt, $lte: endDt },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    AuditLogModel.find({})
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('actorId', 'fullName email role')
      .lean(),
    PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean(),
  ]);

  const customerMap = new Map(customerTrendRaw.map((row) => [row._id, row.count]));
  const vendorMap = new Map(vendorTrendRaw.map((row) => [row._id, row.count]));
  const allDates = Array.from(new Set([...customerMap.keys(), ...vendorMap.keys()])).sort();

  const registrationTrends = allDates.map((date) => ({
    date,
    customers: customerMap.get(date) ?? 0,
    vendors: vendorMap.get(date) ?? 0,
  }));

  return {
    range: {
      startDate: startDt.toISOString().slice(0, 10),
      endDate: endDt.toISOString().slice(0, 10),
    },
    metrics: {
      totalCustomers,
      activeCustomers,
      suspendedCustomers,
      totalVendors,
      approvedVendors,
      pendingApprovalVendors,
      rejectedVendors,
      suspendedVendors,
      rejectedOrSuspendedVendors: rejectedVendors + suspendedVendors,
      pendingKycSubmissions,
      verifiedKycCount,
      rejectedKycCount,
      totalActiveEquipment,
      totalActivePackages,
    },
    registrationTrends,
    recentAuditLogs,
    defaultCommissionBps: configDoc?.defaultCommissionBps ?? 1000,
    deferredModules: {
      bookings: 'Scheduled for Phase 6 (Booking & Inventory Engine)',
      paymentsAndGmv: 'Scheduled for Phase 7 (Razorpay Payments & Ledger)',
      settlementsAndRefunds: 'Scheduled for Phase 7 (Financial Settlements & Refunds)',
    },
  };
}

export async function listAdminVendors(query: {
  q?: string;
  approvalStatus: 'ALL' | VendorApprovalStatus;
  kycStatus: 'ALL' | KycVerificationStatus;
  sort: 'newest' | 'oldest' | 'name' | 'updated';
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {};
  if (query.approvalStatus !== 'ALL') {
    filter.approvalStatus = query.approvalStatus;
  }
  if (query.kycStatus !== 'ALL') {
    if (query.kycStatus === 'NOT_SUBMITTED') {
      filter.$or = [
        { 'kyc.verificationStatus': 'NOT_SUBMITTED' },
        { 'kyc.verificationStatus': { $exists: false } },
      ];
    } else {
      filter['kyc.verificationStatus'] = query.kycStatus;
    }
  }
  if (query.q && query.q.trim()) {
    const rx = new RegExp(escapeRegex(query.q.trim()), 'i');
    const searchConds = [
      { businessName: rx },
      { ownerName: rx },
      { slug: rx },
      { 'address.city': rx },
      { contactEmail: rx },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchConds }];
      delete filter.$or;
    } else {
      filter.$or = searchConds;
    }
  }

  const sortObj: Record<string, 1 | -1> =
    query.sort === 'oldest'
      ? { createdAt: 1 }
      : query.sort === 'name'
        ? { businessName: 1 }
        : query.sort === 'updated'
          ? { updatedAt: -1 }
          : { createdAt: -1 };

  const skip = (query.page - 1) * query.limit;
  const [vendorsRaw, total] = await Promise.all([
    VendorModel.find(filter)
      .select('+kyc +pricingConfig.commissionRateBps')
      .populate('userId', 'fullName email phone isActive createdAt')
      .sort(sortObj)
      .skip(skip)
      .limit(query.limit)
      .lean(),
    VendorModel.countDocuments(filter),
  ]);

  const vendorIds = vendorsRaw.map((v) => v._id);
  const [equipCounts, pkgCounts] = await Promise.all([
    EquipmentModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { vendorId: { $in: vendorIds }, isDeleted: false } },
      { $group: { _id: '$vendorId', count: { $sum: 1 } } },
    ]),
    EventPackageModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { vendorId: { $in: vendorIds }, isDeleted: false } },
      { $group: { _id: '$vendorId', count: { $sum: 1 } } },
    ]),
  ]);

  const eqMap = new Map(equipCounts.map((e) => [e._id.toString(), e.count]));
  const pkgMap = new Map(pkgCounts.map((p) => [p._id.toString(), p.count]));

  const items = vendorsRaw.map((v) => {
    const kycSafe = buildAdminSafeKycSummary(v);
    const owner = v.userId as unknown as {
      _id?: Types.ObjectId;
      fullName?: string;
      email?: string;
      phone?: string;
      isActive?: boolean;
    } | null;

    return {
      _id: v._id.toString(),
      businessName: v.businessName,
      slug: v.slug,
      ownerName: v.ownerName,
      ownerUser: owner
        ? {
            _id: owner._id?.toString() ?? '',
            fullName: owner.fullName ?? '',
            email: owner.email ?? '',
            phone: owner.phone ?? '',
            isActive: owner.isActive ?? false,
          }
        : null,
      city: v.address?.city ?? '',
      state: v.address?.state ?? '',
      pincode: v.address?.pincode ?? '',
      serviceRadiusKm: v.serviceRadiusKm,
      approvalStatus: v.approvalStatus,
      rejectionReason: v.rejectionReason || '',
      isActive: v.isActive,
      commissionRateBps: v.pricingConfig?.commissionRateBps ?? null,
      kycVerificationStatus: kycSafe.verificationStatus,
      kycDocumentCount: kycSafe.documents.length,
      isEligibleForApproval: Boolean(owner?.isActive) && kycSafe.verificationStatus === 'VERIFIED',
      equipmentCount: eqMap.get(v._id.toString()) ?? 0,
      packageCount: pkgMap.get(v._id.toString()) ?? 0,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
    };
  });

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

export async function getAdminVendorDetail(vendorId: string) {
  const vendor = await VendorModel.findById(vendorId)
    .select('+kyc +pricingConfig.commissionRateBps')
    .populate('userId', 'fullName email phone isActive isEmailVerified createdAt lastLoginAt')
    .lean();

  if (!vendor) {
    throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
  }

  const [equipmentCount, activeEquipmentCount, packageCount, recentAuditLogs] = await Promise.all([
    EquipmentModel.countDocuments({ vendorId: vendor._id, isDeleted: false }),
    EquipmentModel.countDocuments({ vendorId: vendor._id, isDeleted: false, isAvailable: true }),
    EventPackageModel.countDocuments({ vendorId: vendor._id, isDeleted: false }),
    AuditLogModel.find({ entityType: 'Vendor', entityId: vendor._id.toString() })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('actorId', 'fullName email role')
      .lean(),
  ]);

  const owner = vendor.userId as unknown as {
    _id?: Types.ObjectId;
    fullName?: string;
    email?: string;
    phone?: string;
    isActive?: boolean;
    isEmailVerified?: boolean;
    createdAt?: Date;
    lastLoginAt?: Date;
  } | null;

  const kycSafe = buildAdminSafeKycSummary(vendor);

  return {
    _id: vendor._id.toString(),
    businessName: vendor.businessName,
    slug: vendor.slug,
    ownerName: vendor.ownerName,
    description: vendor.description,
    contactEmail: vendor.contactEmail || '',
    contactPhone: vendor.contactPhone || '',
    timezone: vendor.timezone,
    address: vendor.address,
    location: vendor.location,
    serviceRadiusKm: vendor.serviceRadiusKm,
    operatingHours: vendor.operatingHours,
    policies: vendor.policies,
    pricingConfig: {
      baseDeliveryFeePaise: vendor.pricingConfig?.baseDeliveryFeePaise ?? 0,
      perKmDeliveryFeePaise: vendor.pricingConfig?.perKmDeliveryFeePaise ?? 0,
      defaultInstallationFeePaise: vendor.pricingConfig?.defaultInstallationFeePaise ?? 0,
      advancePaymentPercent: vendor.pricingConfig?.advancePaymentPercent ?? 30,
      commissionRateBps: vendor.pricingConfig?.commissionRateBps ?? null,
      approvalSlaHours: vendor.pricingConfig?.approvalSlaHours ?? 12,
      gstRegistered: vendor.pricingConfig?.gstRegistered ?? true,
    },
    ratingSummary: vendor.ratingSummary,
    approvalStatus: vendor.approvalStatus,
    rejectionReason: vendor.rejectionReason || '',
    isActive: vendor.isActive,
    lastDecisionByAdminId: vendor.lastDecisionByAdminId
      ? vendor.lastDecisionByAdminId.toString()
      : null,
    lastDecisionAt: vendor.lastDecisionAt ?? null,
    approvalHistory: (vendor.approvalHistory || []).map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      reason: h.reason,
      adminId: h.adminId.toString(),
      decidedAt: h.decidedAt,
    })),
    ownerUser: owner
      ? {
          _id: owner._id?.toString() ?? '',
          fullName: owner.fullName ?? '',
          email: owner.email ?? '',
          phone: owner.phone ?? '',
          isActive: owner.isActive ?? false,
          isEmailVerified: owner.isEmailVerified ?? false,
          createdAt: owner.createdAt ?? null,
          lastLoginAt: owner.lastLoginAt ?? null,
        }
      : null,
    catalogueStats: {
      equipmentCount,
      activeEquipmentCount,
      packageCount,
    },
    kyc: kycSafe,
    recentAuditLogs,
    createdAt: vendor.createdAt,
    updatedAt: vendor.updatedAt,
  };
}

export async function decideVendorApproval(
  vendorId: string,
  input: {
    status: VendorApprovalStatus;
    expectedCurrentStatus?: VendorApprovalStatus;
    reason?: string;
  },
  meta: AdminActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const vendor = await VendorModel.findById(vendorId)
      .select('+kyc +pricingConfig.commissionRateBps')
      .session(session);
    if (!vendor) {
      throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
    }

    if (input.expectedCurrentStatus && vendor.approvalStatus !== input.expectedCurrentStatus) {
      throw new ConflictError(
        `Vendor approval status changed concurrently (expected ${input.expectedCurrentStatus}, current ${vendor.approvalStatus}). Refresh and retry.`,
        'CONCURRENT_APPROVAL_CONFLICT',
      );
    }

    if (vendor.approvalStatus === input.status) {
      throw new ConflictError(
        `Vendor is already in ${input.status} state.`,
        'DUPLICATE_APPROVAL_DECISION',
      );
    }

    const allowedNext = VALID_VENDOR_TRANSITIONS[vendor.approvalStatus] || [];
    if (!allowedNext.includes(input.status)) {
      throw new ConflictError(
        `Invalid vendor approval transition from ${vendor.approvalStatus} to ${input.status}.`,
        'INVALID_APPROVAL_TRANSITION',
      );
    }

    const owner = await UserModel.findById(vendor.userId).session(session);
    if (!owner) {
      throw new NotFoundError('Vendor owner user record not found', 'USER_NOT_FOUND');
    }

    const kycSafe = buildAdminSafeKycSummary(vendor);

    if (input.status === 'APPROVED') {
      if (!owner.isActive) {
        throw new ConflictError(
          'Cannot approve or reactivate vendor whose owner user account is suspended.',
          'VENDOR_OWNER_INACTIVE',
        );
      }
      if (kycSafe.verificationStatus !== 'VERIFIED' || !kycSafe.isEligibleForVerification) {
        throw new ConflictError(
          'Vendor KYC details (PAN & Bank Proof) must be complete and VERIFIED before approving the vendor.',
          'KYC_NOT_VERIFIED',
        );
      }
    }

    const previousState = {
      approvalStatus: vendor.approvalStatus,
      isActive: vendor.isActive,
      rejectionReason: vendor.rejectionReason || '',
    };

    const nextIsActive = input.status === 'SUSPENDED' ? false : true;
    const nextReason =
      input.status === 'REJECTED' || input.status === 'SUSPENDED'
        ? (input.reason || '').trim()
        : '';

    const now = new Date();
    const historyEntry = {
      fromStatus: vendor.approvalStatus,
      toStatus: input.status,
      reason: (input.reason || '').trim(),
      adminId: new Types.ObjectId(meta.adminUserId),
      decidedAt: now,
    };

    // Conditional atomic update guards against out-of-band concurrent transitions
    const updated = await VendorModel.findOneAndUpdate(
      {
        _id: vendor._id,
        approvalStatus: vendor.approvalStatus,
      },
      {
        $set: {
          approvalStatus: input.status,
          isActive: nextIsActive,
          rejectionReason: nextReason,
          lastDecisionByAdminId: new Types.ObjectId(meta.adminUserId),
          lastDecisionAt: now,
        },
        $push: {
          approvalHistory: historyEntry,
        },
      },
      { new: true, session },
    );

    if (!updated) {
      throw new ConflictError(
        'Concurrent vendor state update detected. Please refresh.',
        'CONCURRENT_APPROVAL_CONFLICT',
      );
    }

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: `ADMIN_VENDOR_${input.status}`,
      entityType: 'Vendor',
      entityId: vendor._id.toString(),
      beforeState: previousState,
      afterState: {
        approvalStatus: updated.approvalStatus,
        isActive: updated.isActive,
        rejectionReason: updated.rejectionReason || '',
      },
      metadata: {
        businessName: vendor.businessName,
        reason: (input.reason || '').trim(),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return getAdminVendorDetailInSession(vendor._id.toString(), session);
  });
}

async function getAdminVendorDetailInSession(
  vendorId: string,
  session: Parameters<Parameters<typeof runWithRetryTransaction>[0]>[0],
) {
  const vendor = await VendorModel.findById(vendorId)
    .select('+kyc +pricingConfig.commissionRateBps')
    .populate('userId', 'fullName email phone isActive isEmailVerified createdAt lastLoginAt')
    .session(session)
    .lean();

  if (!vendor) {
    throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
  }

  return {
    _id: vendor._id.toString(),
    businessName: vendor.businessName,
    slug: vendor.slug,
    approvalStatus: vendor.approvalStatus,
    rejectionReason: vendor.rejectionReason || '',
    isActive: vendor.isActive,
    commissionRateBps: vendor.pricingConfig?.commissionRateBps ?? null,
    lastDecisionByAdminId: vendor.lastDecisionByAdminId
      ? vendor.lastDecisionByAdminId.toString()
      : null,
    lastDecisionAt: vendor.lastDecisionAt ?? null,
    approvalHistory: (vendor.approvalHistory || []).map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      reason: h.reason,
      adminId: h.adminId.toString(),
      decidedAt: h.decidedAt,
    })),
    kyc: buildAdminSafeKycSummary(vendor),
  };
}

export async function updateVendorCommissionOverride(
  vendorId: string,
  input: { commissionRateBps: number | null; reason?: string },
  meta: AdminActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const vendor = await VendorModel.findById(vendorId)
      .select('+pricingConfig.commissionRateBps')
      .session(session);

    if (!vendor) {
      throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
    }

    const prevBps = vendor.pricingConfig?.commissionRateBps ?? null;
    vendor.pricingConfig.commissionRateBps = input.commissionRateBps;
    await vendor.save({ session });

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: 'ADMIN_VENDOR_COMMISSION_UPDATED',
      entityType: 'Vendor',
      entityId: vendor._id.toString(),
      beforeState: { commissionRateBps: prevBps },
      afterState: { commissionRateBps: input.commissionRateBps },
      metadata: {
        businessName: vendor.businessName,
        reason: (input.reason || '').trim(),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return {
      vendorId: vendor._id.toString(),
      businessName: vendor.businessName,
      commissionRateBps: input.commissionRateBps,
    };
  });
}

export async function listAdminKycSubmissions(query: {
  q?: string;
  verificationStatus: 'ALL' | KycVerificationStatus;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {};
  if (query.verificationStatus !== 'ALL') {
    if (query.verificationStatus === 'SUBMITTED') {
      filter.$or = [
        { 'kyc.verificationStatus': 'SUBMITTED' },
        { 'kyc.verificationStatus': { $exists: false }, 'kyc.submittedAt': { $ne: null } },
      ];
    } else if (query.verificationStatus === 'NOT_SUBMITTED') {
      filter.$or = [
        { 'kyc.verificationStatus': 'NOT_SUBMITTED' },
        { 'kyc.verificationStatus': { $exists: false }, 'kyc.submittedAt': null },
      ];
    } else {
      filter['kyc.verificationStatus'] = query.verificationStatus;
    }
  }

  if (query.q && query.q.trim()) {
    const rx = new RegExp(escapeRegex(query.q.trim()), 'i');
    const searchConds = [{ businessName: rx }, { ownerName: rx }, { 'address.city': rx }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchConds }];
      delete filter.$or;
    } else {
      filter.$or = searchConds;
    }
  }

  const skip = (query.page - 1) * query.limit;
  const [vendorsRaw, total] = await Promise.all([
    VendorModel.find(filter)
      .select('+kyc')
      .populate('userId', 'fullName email phone isActive')
      .sort({ 'kyc.submittedAt': -1, updatedAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    VendorModel.countDocuments(filter),
  ]);

  const items = vendorsRaw.map((v) => {
    const owner = v.userId as unknown as {
      _id?: Types.ObjectId;
      fullName?: string;
      email?: string;
      phone?: string;
      isActive?: boolean;
    } | null;

    return {
      vendorId: v._id.toString(),
      businessName: v.businessName,
      slug: v.slug,
      ownerName: v.ownerName,
      city: v.address?.city ?? '',
      approvalStatus: v.approvalStatus,
      ownerEmail: owner?.email ?? '',
      kyc: buildAdminSafeKycSummary(v),
    };
  });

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

export async function getAdminVendorKycSignedUrl(
  vendorId: string,
  docId: string,
  meta: AdminActorMeta,
) {
  const vendor = await VendorModel.findById(vendorId).select('+kyc businessName').lean();
  if (!vendor || !vendor.kyc) {
    throw new NotFoundError('Vendor KYC record not found', 'KYC_NOT_FOUND');
  }

  const doc = (vendor.kyc.documents || []).find((d) => d._id.toString() === docId);
  if (!doc) {
    throw new NotFoundError('KYC document not found for this vendor', 'KYC_DOCUMENT_NOT_FOUND');
  }

  const { signedUrl, expiresAtUtc } = generatePrivateKycSignedUrl({
    publicId: doc.publicId,
    resourceType: doc.resourceType,
    ttlSeconds: 60,
  });

  await recordAuditLog({
    actorId: meta.adminUserId,
    actorRole: 'SUPER_ADMIN',
    action: 'KYC_DOCUMENT_ACCESSED',
    entityType: 'VendorKycDocument',
    entityId: docId,
    metadata: {
      vendorId,
      businessName: vendor.businessName,
      docType: doc.docType,
      ttlSeconds: 60,
      accessedByAdmin: true,
    },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    requestId: meta.requestId,
  });

  return {
    vendorId,
    docId,
    docType: doc.docType,
    signedUrl,
    expiresAtUtc,
    ttlSeconds: 60,
  };
}

export async function decideVendorKyc(
  vendorId: string,
  input: { decision: 'VERIFIED' | 'REJECTED'; reason?: string },
  meta: AdminActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const vendor = await VendorModel.findById(vendorId).select('+kyc').session(session);
    if (!vendor) {
      throw new NotFoundError('Vendor not found', 'VENDOR_NOT_FOUND');
    }

    const kyc = vendor.kyc || { documents: [] };
    const currentStatus: KycVerificationStatus =
      kyc.verificationStatus || (kyc.submittedAt ? 'SUBMITTED' : 'NOT_SUBMITTED');

    if (currentStatus === input.decision) {
      throw new ConflictError(
        `KYC verification is already ${input.decision}.`,
        'DUPLICATE_KYC_DECISION',
      );
    }

    const safeCheck = buildAdminSafeKycSummary({
      approvalStatus: vendor.approvalStatus,
      kyc,
    });

    if (input.decision === 'VERIFIED' && !safeCheck.isEligibleForVerification) {
      throw new BadRequestError(
        'Cannot verify KYC: encrypted PAN, bank details, and required PAN + BANK_PROOF documents must all be uploaded first.',
        'INCOMPLETE_KYC_DOCUMENTATION',
      );
    }

    const now = new Date();
    const adminObjectId = new Types.ObjectId(meta.adminUserId);
    const updatedDocs = (kyc.documents || []).map((doc) => ({
      ...doc,
      verified: input.decision === 'VERIFIED',
    }));

    const reasonText =
      input.decision === 'REJECTED' ? (input.reason || '').trim() : (input.reason || '').trim();
    const kycHistory = [
      ...(kyc.kycHistory || []),
      {
        decision: input.decision,
        reason: reasonText,
        adminId: adminObjectId,
        decidedAt: now,
      },
    ];

    vendor.kyc = {
      ...kyc,
      verificationStatus: input.decision,
      rejectionReason: input.decision === 'REJECTED' ? reasonText : '',
      reviewedByAdminId: adminObjectId,
      reviewedAt: now,
      documents: updatedDocs,
      kycHistory,
    };

    // If an APPROVED vendor fails a re-KYC review, hold public visibility by moving back to PENDING_APPROVAL until corrected
    const prevApprovalStatus = vendor.approvalStatus;
    if (input.decision === 'REJECTED' && vendor.approvalStatus === 'APPROVED') {
      vendor.approvalStatus = 'PENDING_APPROVAL';
      vendor.rejectionReason = reasonText;
      vendor.approvalHistory = [
        ...(vendor.approvalHistory || []),
        {
          fromStatus: prevApprovalStatus,
          toStatus: 'PENDING_APPROVAL',
          reason: `KYC rejected: ${reasonText}`,
          adminId: adminObjectId,
          decidedAt: now,
        },
      ];
    }

    vendor.markModified('kyc');
    await vendor.save({ session });

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: input.decision === 'VERIFIED' ? 'ADMIN_KYC_VERIFIED' : 'ADMIN_KYC_REJECTED',
      entityType: 'Vendor',
      entityId: vendor._id.toString(),
      beforeState: {
        verificationStatus: currentStatus,
        approvalStatus: prevApprovalStatus,
      },
      afterState: {
        verificationStatus: input.decision,
        approvalStatus: vendor.approvalStatus,
      },
      metadata: {
        businessName: vendor.businessName,
        reason: reasonText,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return {
      vendorId: vendor._id.toString(),
      approvalStatus: vendor.approvalStatus,
      kyc: buildAdminSafeKycSummary(vendor),
    };
  });
}

export async function listAdminCustomers(query: {
  q?: string;
  status: 'ALL' | 'ACTIVE' | 'SUSPENDED';
  sort: 'newest' | 'oldest' | 'name';
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = { role: 'CUSTOMER' };
  if (query.status === 'ACTIVE') filter.isActive = true;
  if (query.status === 'SUSPENDED') filter.isActive = false;
  if (query.q && query.q.trim()) {
    const rx = new RegExp(escapeRegex(query.q.trim()), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }, { phone: rx }];
  }

  const sortObj: Record<string, 1 | -1> =
    query.sort === 'oldest'
      ? { createdAt: 1 }
      : query.sort === 'name'
        ? { fullName: 1 }
        : { createdAt: -1 };

  const skip = (query.page - 1) * query.limit;
  const [customers, total] = await Promise.all([
    UserModel.find(filter)
      .select(
        '_id fullName email phone role isActive isEmailVerified addresses lastLoginAt createdAt updatedAt',
      )
      .sort(sortObj)
      .skip(skip)
      .limit(query.limit)
      .lean(),
    UserModel.countDocuments(filter),
  ]);

  const items = customers.map((c) => ({
    _id: c._id.toString(),
    fullName: c.fullName,
    email: c.email,
    phone: c.phone,
    isActive: c.isActive,
    isEmailVerified: c.isEmailVerified,
    savedAddressCount: (c.addresses || []).length,
    lastLoginAt: c.lastLoginAt ?? null,
    createdAt: c.createdAt,
  }));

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

export async function getAdminCustomerDetail(customerId: string) {
  const customer = await UserModel.findOne({ _id: customerId, role: 'CUSTOMER' })
    .select(
      '_id fullName email phone role isActive isEmailVerified addresses lastLoginAt createdAt updatedAt',
    )
    .lean();

  if (!customer) {
    throw new NotFoundError('Customer not found', 'CUSTOMER_NOT_FOUND');
  }

  const auditLogs = await AuditLogModel.find({
    $or: [{ entityType: 'User', entityId: customer._id.toString() }, { actorId: customer._id }],
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .populate('actorId', 'fullName email role')
    .lean();

  return {
    customer: {
      _id: customer._id.toString(),
      fullName: customer.fullName,
      email: customer.email,
      phone: customer.phone,
      isActive: customer.isActive,
      isEmailVerified: customer.isEmailVerified,
      addresses: (customer.addresses || []).map((a) => ({
        _id: a._id.toString(),
        label: a.label,
        city: a.city,
        state: a.state,
        pincode: a.pincode,
        isDefault: a.isDefault,
      })),
      lastLoginAt: customer.lastLoginAt ?? null,
      createdAt: customer.createdAt,
    },
    auditLogs,
  };
}

export async function updateCustomerAccountStatus(
  customerId: string,
  input: { isActive: boolean; reason: string },
  meta: AdminActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const customer = await UserModel.findOne({ _id: customerId, role: 'CUSTOMER' })
      .select('+refreshTokenSessions')
      .session(session);
    if (!customer) {
      throw new NotFoundError('Customer account not found', 'CUSTOMER_NOT_FOUND');
    }

    if (customer.isActive === input.isActive) {
      throw new ConflictError(
        `Customer account is already ${input.isActive ? 'ACTIVE' : 'SUSPENDED'}.`,
        'DUPLICATE_CUSTOMER_STATUS',
      );
    }

    const previousState = { isActive: customer.isActive };
    customer.isActive = input.isActive;

    // Immediately revoke all active refresh-token sessions on suspension
    if (!input.isActive && Array.isArray(customer.refreshTokenSessions)) {
      const now = new Date();
      for (const sess of customer.refreshTokenSessions) {
        if (!sess.revokedAt) {
          sess.revokedAt = now;
        }
      }
      customer.markModified('refreshTokenSessions');
    }

    await customer.save({ session });

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: input.isActive ? 'ADMIN_CUSTOMER_REACTIVATED' : 'ADMIN_CUSTOMER_SUSPENDED',
      entityType: 'User',
      entityId: customer._id.toString(),
      beforeState: previousState,
      afterState: { isActive: customer.isActive },
      metadata: {
        reason: input.reason,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return {
      _id: customer._id.toString(),
      fullName: customer.fullName,
      email: customer.email,
      isActive: customer.isActive,
    };
  });
}

export async function listAdminCategories() {
  const [categories, equipmentCounts] = await Promise.all([
    CategoryModel.find({}).sort({ displayOrder: 1, name: 1 }).lean(),
    EquipmentModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { isDeleted: false } },
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(equipmentCounts.map((c) => [c._id.toString(), c.count]));

  return categories.map((cat) => ({
    _id: cat._id.toString(),
    name: cat.name,
    slug: cat.slug,
    description: cat.description,
    iconName: cat.iconName,
    image: cat.image ?? null,
    displayOrder: cat.displayOrder,
    isActive: cat.isActive,
    equipmentCount: countMap.get(cat._id.toString()) ?? 0,
    createdAt: cat.createdAt,
    updatedAt: cat.updatedAt,
  }));
}

export async function createAdminCategory(
  input: {
    name: string;
    slug: string;
    description: string;
    iconName: string;
    image?: { publicId: string; url: string };
    displayOrder: number;
    isActive: boolean;
  },
  meta: AdminActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const duplicate = await CategoryModel.findOne({
      $or: [
        { slug: input.slug.toLowerCase() },
        { name: new RegExp(`^${escapeRegex(input.name)}$`, 'i') },
      ],
    }).session(session);

    if (duplicate) {
      throw new ConflictError(
        `Category with slug "${input.slug}" or name "${input.name}" already exists.`,
        'DUPLICATE_CATEGORY',
      );
    }

    const [created] = await CategoryModel.create([input], { session });

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: 'ADMIN_CATEGORY_CREATED',
      entityType: 'Category',
      entityId: created._id.toString(),
      afterState: {
        name: created.name,
        slug: created.slug,
        displayOrder: created.displayOrder,
        isActive: created.isActive,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return created.toJSON();
  });
}

export async function updateAdminCategory(
  categoryId: string,
  input: {
    name?: string;
    slug?: string;
    description?: string;
    iconName?: string;
    image?: { publicId: string; url: string } | null;
    displayOrder?: number;
    isActive?: boolean;
  },
  meta: AdminActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const cat = await CategoryModel.findById(categoryId).session(session);
    if (!cat) {
      throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
    }

    if (input.slug || input.name) {
      const orChecks: Record<string, unknown>[] = [];
      if (input.slug) orChecks.push({ slug: input.slug.toLowerCase() });
      if (input.name) orChecks.push({ name: new RegExp(`^${escapeRegex(input.name)}$`, 'i') });
      const conflict = await CategoryModel.findOne({
        _id: { $ne: cat._id },
        $or: orChecks,
      }).session(session);
      if (conflict) {
        throw new ConflictError(
          'Another category already uses this name or slug.',
          'DUPLICATE_CATEGORY',
        );
      }
    }

    const beforeState = {
      name: cat.name,
      slug: cat.slug,
      displayOrder: cat.displayOrder,
      isActive: cat.isActive,
    };

    if (typeof input.name === 'string') cat.name = input.name;
    if (typeof input.slug === 'string') cat.slug = input.slug.toLowerCase();
    if (typeof input.description === 'string') cat.description = input.description;
    if (typeof input.iconName === 'string') cat.iconName = input.iconName;
    if (input.image === null) cat.image = undefined;
    else if (input.image) cat.image = input.image;
    if (typeof input.displayOrder === 'number') cat.displayOrder = input.displayOrder;
    if (typeof input.isActive === 'boolean') cat.isActive = input.isActive;

    await cat.save({ session });

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: 'ADMIN_CATEGORY_UPDATED',
      entityType: 'Category',
      entityId: cat._id.toString(),
      beforeState,
      afterState: {
        name: cat.name,
        slug: cat.slug,
        displayOrder: cat.displayOrder,
        isActive: cat.isActive,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return cat.toJSON();
  });
}

export async function deleteAdminCategory(categoryId: string, meta: AdminActorMeta) {
  return runWithRetryTransaction(async (session) => {
    const cat = await CategoryModel.findById(categoryId).session(session);
    if (!cat) {
      throw new NotFoundError('Category not found', 'CATEGORY_NOT_FOUND');
    }

    const referencedCount = await EquipmentModel.countDocuments({
      categoryId: cat._id,
    }).session(session);

    if (referencedCount > 0) {
      throw new ConflictError(
        `Cannot delete category "${cat.name}" because ${referencedCount} equipment record(s) reference it. Set it inactive instead.`,
        'CATEGORY_IN_USE',
      );
    }

    await CategoryModel.deleteOne({ _id: cat._id }, { session });

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: 'ADMIN_CATEGORY_DELETED',
      entityType: 'Category',
      entityId: cat._id.toString(),
      beforeState: { name: cat.name, slug: cat.slug },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return { deletedId: cat._id.toString() };
  });
}

export async function getAdminPlatformConfig() {
  let config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' })
    .populate('updatedByAdminId', 'fullName email')
    .lean();

  if (!config) {
    await PlatformConfigModel.create({ configKey: 'GLOBAL' });
    config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' })
      .populate('updatedByAdminId', 'fullName email')
      .lean();
  }

  const recentChanges = await AuditLogModel.find({
    entityType: 'PlatformConfig',
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .populate('actorId', 'fullName email role')
    .lean();

  return {
    config,
    recentChanges,
  };
}

export async function updateAdminPlatformConfig(
  input: {
    defaultCommissionBps?: number;
    defaultAdvancePercent?: number;
    holdDurationMinutes?: number;
    pendingPaymentDeadlineMinutes?: number;
    defaultVendorApprovalSlaHours?: number;
    maxBookingDurationDays?: number;
    maxAdvanceBookingDays?: number;
    roadDetourMultiplierBps?: number;
    cancellationRules?: Array<{ hoursBeforeEvent: number; refundPercent: number }>;
  },
  meta: AdminActorMeta,
) {
  return runWithRetryTransaction(async (session) => {
    let config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).session(session);
    if (!config) {
      [config] = await PlatformConfigModel.create([{ configKey: 'GLOBAL' }], { session });
    }

    const beforeState = {
      defaultCommissionBps: config.defaultCommissionBps,
      defaultAdvancePercent: config.defaultAdvancePercent,
      holdDurationMinutes: config.holdDurationMinutes,
      pendingPaymentDeadlineMinutes: config.pendingPaymentDeadlineMinutes,
      defaultVendorApprovalSlaHours: config.defaultVendorApprovalSlaHours,
      maxBookingDurationDays: config.maxBookingDurationDays,
      maxAdvanceBookingDays: config.maxAdvanceBookingDays,
      roadDetourMultiplierBps: config.roadDetourMultiplierBps,
      cancellationRules: config.cancellationRules,
    };

    if (typeof input.defaultCommissionBps === 'number') {
      config.defaultCommissionBps = input.defaultCommissionBps;
    }
    if (typeof input.defaultAdvancePercent === 'number') {
      config.defaultAdvancePercent = input.defaultAdvancePercent;
    }
    if (typeof input.holdDurationMinutes === 'number') {
      config.holdDurationMinutes = input.holdDurationMinutes;
    }
    if (typeof input.pendingPaymentDeadlineMinutes === 'number') {
      config.pendingPaymentDeadlineMinutes = input.pendingPaymentDeadlineMinutes;
    }
    if (typeof input.defaultVendorApprovalSlaHours === 'number') {
      config.defaultVendorApprovalSlaHours = input.defaultVendorApprovalSlaHours;
    }
    if (typeof input.maxBookingDurationDays === 'number') {
      config.maxBookingDurationDays = input.maxBookingDurationDays;
    }
    if (typeof input.maxAdvanceBookingDays === 'number') {
      config.maxAdvanceBookingDays = input.maxAdvanceBookingDays;
    }
    if (typeof input.roadDetourMultiplierBps === 'number') {
      config.roadDetourMultiplierBps = input.roadDetourMultiplierBps;
    }
    if (Array.isArray(input.cancellationRules)) {
      config.cancellationRules = [...input.cancellationRules].sort(
        (a, b) => b.hoursBeforeEvent - a.hoursBeforeEvent,
      );
    }

    config.updatedByAdminId = new Types.ObjectId(meta.adminUserId);
    await config.save({ session });

    const afterState = {
      defaultCommissionBps: config.defaultCommissionBps,
      defaultAdvancePercent: config.defaultAdvancePercent,
      holdDurationMinutes: config.holdDurationMinutes,
      pendingPaymentDeadlineMinutes: config.pendingPaymentDeadlineMinutes,
      defaultVendorApprovalSlaHours: config.defaultVendorApprovalSlaHours,
      maxBookingDurationDays: config.maxBookingDurationDays,
      maxAdvanceBookingDays: config.maxAdvanceBookingDays,
      roadDetourMultiplierBps: config.roadDetourMultiplierBps,
      cancellationRules: config.cancellationRules,
    };

    await recordAuditLog({
      actorId: meta.adminUserId,
      actorRole: 'SUPER_ADMIN',
      action: 'ADMIN_PLATFORM_CONFIG_UPDATED',
      entityType: 'PlatformConfig',
      entityId: config._id.toString(),
      beforeState,
      afterState,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return config.toObject();
  });
}

export { listAuditLogs };
