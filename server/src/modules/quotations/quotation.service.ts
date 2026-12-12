import crypto from 'crypto';
import { Types } from 'mongoose';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/AppError';
import { assertNonNegativeSafeInt, calcLineRentalPaise } from '../../utils/money';
import { runWithRetryTransaction } from '../../utils/transaction';
import { recordAuditLog } from '../audit/audit.service';
import {
  BookingLineItemSnapshot,
  BookingModel,
  BookingPriceSnapshot,
} from '../bookings/booking.model';
import { computeRequestFingerprint } from '../bookings/booking.service';
import { IdempotencyRecordModel } from '../bookings/idempotencyRecord.model';
import {
  computeAuthoritativeBookingPricing,
  computeDeliveryDistanceForVendor,
} from '../bookings/pricing.service';
import { EquipmentModel } from '../equipment/equipment.model';
import {
  allocateInventoryAtomic,
  expandAndAggregateRequirements,
  RequestedOrderItemInput,
} from '../inventory/inventoryEngine.service';
import { enqueueOutboxEvent } from '../outbox/outbox.service';
import { EventPackageModel } from '../packages/eventPackage.model';
import { PlatformConfigModel } from '../platformConfig/platformConfig.model';
import { UserModel } from '../users/user.model';
import { VendorModel } from '../vendors/vendor.model';
import { QuotationDoc, QuotationItemDoc, QuotationModel } from './quotation.model';

function generateQuotationNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TKQ-${datePart}-${rand}`;
}

function generateConvertedBookingNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TK-${datePart}-${rand}`;
}

const DEFAULT_CANCELLATION_RULES = [
  { hoursBeforeEvent: 168, refundPercent: 90 },
  { hoursBeforeEvent: 72, refundPercent: 50 },
  { hoursBeforeEvent: 0, refundPercent: 0 },
];

const DEFAULT_TAX_NOTE =
  'Unresolved Business Assumption: GST treatment awaits final CA/tax sign-off prior to Phase 7 financial activation.';

export async function createCustomerQuotation(params: {
  customerId: string;
  vendorId: string;
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  venueAddress: string;
  venueCoordinates: [number, number];
  contactPhone: string;
  customerNotes?: string;
  items: RequestedOrderItemInput[];
  requestId?: string;
  ipAddress?: string;
}) {
  const [preVendor, preConfig] = await Promise.all([
    VendorModel.findById(params.vendorId).select('+pricingConfig.commissionRateBps').lean(),
    PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean(),
  ]);

  if (!preVendor || preVendor.approvalStatus !== 'APPROVED' || !preVendor.isActive) {
    throw new NotFoundError('Approved vendor not found.', 'VENDOR_UNAVAILABLE');
  }

  const distanceInfo = computeDeliveryDistanceForVendor({
    vendorCoordinates: preVendor.location.coordinates,
    venueCoordinates: params.venueCoordinates,
    serviceRadiusKm: preVendor.serviceRadiusKm,
    roadDetourMultiplierBps: preConfig?.roadDetourMultiplierBps ?? 12500,
  });

  const now = new Date();
  return runWithRetryTransaction(async (session) => {
    const [vendor, config] = await Promise.all([
      VendorModel.findById(params.vendorId)
        .select('+pricingConfig.commissionRateBps')
        .session(session),
      PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).session(session),
    ]);

    if (!vendor || vendor.approvalStatus !== 'APPROVED' || !vendor.isActive) {
      throw new ConflictError('Vendor is unavailable or suspended.', 'VENDOR_UNAVAILABLE');
    }

    const owner = await UserModel.findById(vendor.userId).select('isActive').session(session);
    if (!owner || !owner.isActive) {
      throw new ConflictError('Vendor account is inactive.', 'VENDOR_UNAVAILABLE');
    }

    const effectiveConfig = config ?? {
      defaultCommissionBps: 1000,
      defaultAdvancePercent: 30,
      gstRateBps: 1800,
      maxBookingDurationDays: 30,
      maxAdvanceBookingDays: 365,
    };

    const vendorTimezone = vendor.timezone || 'Asia/Kolkata';
    const plan = await expandAndAggregateRequirements({
      vendorId: vendor._id,
      vendorTimezone,
      items: params.items,
      eventStartDate: params.eventStartDate,
      eventEndDate: params.eventEndDate,
      maxBookingDurationDays: effectiveConfig.maxBookingDurationDays,
      maxAdvanceBookingDays: effectiveConfig.maxAdvanceBookingDays,
      now,
      session,
    });

    const initialPriceSnapshot = computeAuthoritativeBookingPricing({
      vendor,
      config: effectiveConfig,
      lineItems: plan.lineItems,
      deliveryDistanceMeters: distanceInfo.deliveryDistanceMeters,
      distanceCalculationMethod: distanceInfo.distanceCalculationMethod,
      discountPaise: 0,
      paymentMode: 'ADVANCE',
    });

    const customerObjId = new Types.ObjectId(params.customerId);
    const quotationItems: QuotationItemDoc[] = plan.lineItems.map((li) => ({
      itemType: li.itemType,
      sourceId: li.sourceId,
      nameSnapshot: li.nameSnapshot,
      quantity: li.quantity,
      unitDailyRatePaise: li.unitDailyRatePaise,
      lineRentalPaise: li.lineRentalPaise,
      installationChargePaise: li.installationChargePaise,
      securityDepositPaise: li.securityDepositPaise,
    }));

    const [created] = await QuotationModel.create(
      [
        {
          quotationNumber: generateQuotationNumber(),
          customerId: customerObjId,
          vendorId: vendor._id,
          vendorTimezone,
          eventDetails: {
            eventType: params.eventType,
            eventStartDate: params.eventStartDate,
            eventEndDate: params.eventEndDate,
            rentalDays: plan.rentalDays,
            venueAddress: params.venueAddress,
            venueLocation: {
              type: 'Point',
              coordinates: params.venueCoordinates,
            },
            contactPhone: params.contactPhone,
            customerNotes: params.customerNotes ?? '',
          },
          items: quotationItems,
          priceSnapshot: initialPriceSnapshot,
          vendorResponseNotes: '',
          validUntil: null,
          status: 'REQUESTED',
          convertedBookingId: null,
          revisionHistory: [
            {
              revisionNumber: 1,
              status: 'REQUESTED',
              actorUserId: customerObjId,
              actorRole: 'CUSTOMER',
              items: quotationItems,
              priceSnapshot: initialPriceSnapshot,
              validUntil: null,
              note: params.customerNotes?.trim() || 'Initial quotation requested by customer',
              createdAt: now,
            },
          ],
        },
      ],
      { session },
    );

    await enqueueOutboxEvent({
      eventType: 'QUOTATION_REQUESTED',
      aggregateType: 'Quotation',
      aggregateId: created._id.toString(),
      payload: {
        quotationId: created._id.toString(),
        quotationNumber: created.quotationNumber,
        vendorId: vendor._id.toString(),
        customerId: params.customerId,
      },
      session,
    });

    await recordAuditLog({
      actorId: params.customerId,
      actorRole: 'CUSTOMER',
      action: 'QUOTATION_REQUESTED',
      entityType: 'Quotation',
      entityId: created._id.toString(),
      afterState: {
        quotationNumber: created.quotationNumber,
        vendorId: vendor._id.toString(),
        itemCount: quotationItems.length,
      },
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      session,
    });

    return created.toJSON();
  });
}

export async function listCustomerQuotations(params: {
  customerId: string;
  status?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = { customerId: new Types.ObjectId(params.customerId) };
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }
  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    QuotationModel.find(filter)
      .populate('vendorId', 'businessName slug address.city contactPhone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    QuotationModel.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function listVendorQuotations(params: {
  vendorId: Types.ObjectId;
  status?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = { vendorId: params.vendorId };
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }
  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    QuotationModel.find(filter)
      .populate('customerId', 'fullName email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    QuotationModel.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getScopedQuotationDetail(params: {
  quotationId: string;
  actorUserId: string;
  actorRole: 'CUSTOMER' | 'VENDOR' | 'SUPER_ADMIN';
  actorVendorId?: string;
}) {
  const doc = await QuotationModel.findById(params.quotationId)
    .populate('vendorId', 'businessName slug address.city contactPhone timezone pricingConfig')
    .populate('customerId', 'fullName email phone')
    .lean();

  if (!doc) {
    throw new NotFoundError('Quotation not found', 'QUOTATION_NOT_FOUND');
  }

  const custId =
    typeof doc.customerId === 'object' && doc.customerId && '_id' in doc.customerId
      ? (doc.customerId as { _id: Types.ObjectId })._id.toString()
      : String(doc.customerId);
  const vendId =
    typeof doc.vendorId === 'object' && doc.vendorId && '_id' in doc.vendorId
      ? (doc.vendorId as { _id: Types.ObjectId })._id.toString()
      : String(doc.vendorId);

  if (params.actorRole === 'CUSTOMER' && custId !== params.actorUserId) {
    throw new ForbiddenError('You do not have permission to view this quotation.');
  }
  if (params.actorRole === 'VENDOR' && (!params.actorVendorId || vendId !== params.actorVendorId)) {
    throw new ForbiddenError('You cannot access another vendor quotation.');
  }

  return doc;
}

export interface VendorQuoteResponseItemInput {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: string;
  quantity: number;
  customUnitDailyRatePaise?: number;
  customInstallationChargePaise?: number;
  customSecurityDepositPaise?: number;
}

export async function respondVendorQuotation(params: {
  quotationId: string;
  vendorId: Types.ObjectId;
  vendorUserId: string;
  action: 'QUOTE' | 'DECLINE';
  items?: VendorQuoteResponseItemInput[];
  discountPaise?: number;
  validHours?: number;
  vendorResponseNotes?: string;
  requestId?: string;
  ipAddress?: string;
}) {
  const now = new Date();
  return runWithRetryTransaction(async (session) => {
    const quotation = await QuotationModel.findOne({
      _id: new Types.ObjectId(params.quotationId),
      vendorId: params.vendorId,
    }).session(session);

    if (!quotation) {
      throw new NotFoundError('Quotation not found for this vendor', 'QUOTATION_NOT_FOUND');
    }

    if (quotation.status !== 'REQUESTED' && quotation.status !== 'QUOTED') {
      throw new ConflictError(
        `Quotation in status ${quotation.status} cannot be updated.`,
        'INVALID_QUOTATION_STATE',
      );
    }

    const nextRevision = quotation.revisionHistory.length + 1;

    if (params.action === 'DECLINE') {
      const updated = await QuotationModel.findOneAndUpdate(
        { _id: quotation._id, vendorId: params.vendorId, status: quotation.status },
        {
          $set: {
            status: 'DECLINED_BY_VENDOR',
            vendorResponseNotes: params.vendorResponseNotes?.trim() || 'Declined by vendor',
          },
          $push: {
            revisionHistory: {
              revisionNumber: nextRevision,
              status: 'DECLINED_BY_VENDOR',
              actorUserId: new Types.ObjectId(params.vendorUserId),
              actorRole: 'VENDOR',
              items: quotation.items,
              priceSnapshot: quotation.priceSnapshot,
              validUntil: null,
              note: params.vendorResponseNotes?.trim() || 'Declined by vendor',
              createdAt: now,
            },
          },
        },
        { session, new: true },
      );

      if (!updated) {
        throw new ConflictError('Quotation modified concurrently', 'CONCURRENT_QUOTATION_UPDATE');
      }

      await enqueueOutboxEvent({
        eventType: 'QUOTATION_DECLINED',
        aggregateType: 'Quotation',
        aggregateId: updated._id.toString(),
        payload: {
          quotationId: updated._id.toString(),
          quotationNumber: updated.quotationNumber,
          vendorId: params.vendorId.toString(),
        },
        session,
      });

      await recordAuditLog({
        actorId: params.vendorUserId,
        actorRole: 'VENDOR',
        action: 'QUOTATION_DECLINED',
        entityType: 'Quotation',
        entityId: updated._id.toString(),
        afterState: { status: 'DECLINED_BY_VENDOR' },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        session,
      });

      return updated.toJSON();
    }

    // action === 'QUOTE': validate items & vendor catalog ownership + compute authoritative pricing
    if (!params.items || params.items.length === 0) {
      throw new BadRequestError(
        'At least one quotation line item is required when issuing a quote.',
      );
    }

    const [vendor, config] = await Promise.all([
      VendorModel.findById(params.vendorId)
        .select('+pricingConfig.commissionRateBps')
        .session(session),
      PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).session(session),
    ]);
    if (!vendor || vendor.approvalStatus !== 'APPROVED' || !vendor.isActive) {
      throw new ConflictError('Approved active vendor profile required to quote.');
    }

    const effectiveConfig = config ?? {
      defaultCommissionBps: 1000,
      defaultAdvancePercent: 30,
      gstRateBps: 1800,
      maxBookingDurationDays: 30,
      maxAdvanceBookingDays: 365,
      roadDetourMultiplierBps: 12500,
    };

    const plan = await expandAndAggregateRequirements({
      vendorId: vendor._id,
      vendorTimezone: vendor.timezone || 'Asia/Kolkata',
      items: params.items.map((i) => ({
        itemType: i.itemType,
        sourceId: i.sourceId,
        quantity: i.quantity,
      })),
      eventStartDate: quotation.eventDetails.eventStartDate,
      eventEndDate: quotation.eventDetails.eventEndDate,
      maxBookingDurationDays: effectiveConfig.maxBookingDurationDays,
      maxAdvanceBookingDays: effectiveConfig.maxAdvanceBookingDays,
      now,
      session,
    });

    const eqIds = params.items
      .filter((i) => i.itemType === 'EQUIPMENT')
      .map((i) => new Types.ObjectId(i.sourceId));
    const pkgIds = params.items
      .filter((i) => i.itemType === 'PACKAGE')
      .map((i) => new Types.ObjectId(i.sourceId));

    const [eqDocs, pkgDocs] = await Promise.all([
      eqIds.length ? EquipmentModel.find({ _id: { $in: eqIds } }).session(session) : [],
      pkgIds.length ? EventPackageModel.find({ _id: { $in: pkgIds } }).session(session) : [],
    ]);
    const eqMap = new Map(eqDocs.map((d) => [d._id.toString(), d]));
    const pkgMap = new Map(pkgDocs.map((d) => [d._id.toString(), d]));

    const revisedLineItems: BookingLineItemSnapshot[] = params.items.map((reqItem) => {
      if (reqItem.itemType === 'EQUIPMENT') {
        const eq = eqMap.get(reqItem.sourceId)!;
        const unitRate =
          reqItem.customUnitDailyRatePaise !== undefined
            ? assertNonNegativeSafeInt(reqItem.customUnitDailyRatePaise, 'customUnitDailyRatePaise')
            : eq.dailyRatePaise;
        const installFee =
          reqItem.customInstallationChargePaise !== undefined
            ? assertNonNegativeSafeInt(
                reqItem.customInstallationChargePaise,
                'customInstallationChargePaise',
              )
            : eq.installationChargePaise * reqItem.quantity;
        const deposit =
          reqItem.customSecurityDepositPaise !== undefined
            ? assertNonNegativeSafeInt(
                reqItem.customSecurityDepositPaise,
                'customSecurityDepositPaise',
              )
            : eq.securityDepositPaise * reqItem.quantity;
        return {
          itemType: 'EQUIPMENT',
          sourceId: eq._id,
          nameSnapshot: eq.name,
          quantity: reqItem.quantity,
          unitDailyRatePaise: unitRate,
          lineRentalPaise: calcLineRentalPaise(unitRate, reqItem.quantity, plan.rentalDays),
          installationChargePaise: installFee,
          securityDepositPaise: deposit,
        };
      }

      const pkg = pkgMap.get(reqItem.sourceId)!;
      const unitRate =
        reqItem.customUnitDailyRatePaise !== undefined
          ? assertNonNegativeSafeInt(reqItem.customUnitDailyRatePaise, 'customUnitDailyRatePaise')
          : pkg.packageDailyRatePaise;
      const deposit =
        reqItem.customSecurityDepositPaise !== undefined
          ? assertNonNegativeSafeInt(
              reqItem.customSecurityDepositPaise,
              'customSecurityDepositPaise',
            )
          : pkg.securityDepositPaise * reqItem.quantity;
      const installFee =
        reqItem.customInstallationChargePaise !== undefined
          ? assertNonNegativeSafeInt(
              reqItem.customInstallationChargePaise,
              'customInstallationChargePaise',
            )
          : 0;
      return {
        itemType: 'PACKAGE',
        sourceId: pkg._id,
        nameSnapshot: pkg.name,
        quantity: reqItem.quantity,
        unitDailyRatePaise: unitRate,
        lineRentalPaise: calcLineRentalPaise(unitRate, reqItem.quantity, plan.rentalDays),
        installationChargePaise: installFee,
        securityDepositPaise: deposit,
      };
    });

    const distanceInfo = computeDeliveryDistanceForVendor({
      vendorCoordinates: vendor.location.coordinates,
      venueCoordinates: quotation.eventDetails.venueLocation.coordinates,
      serviceRadiusKm: vendor.serviceRadiusKm,
      roadDetourMultiplierBps: effectiveConfig.roadDetourMultiplierBps ?? 12500,
    });

    const discountPaise =
      params.discountPaise !== undefined
        ? assertNonNegativeSafeInt(params.discountPaise, 'discountPaise')
        : 0;

    const priceSnapshot = computeAuthoritativeBookingPricing({
      vendor,
      config: effectiveConfig,
      lineItems: revisedLineItems,
      deliveryDistanceMeters: distanceInfo.deliveryDistanceMeters,
      distanceCalculationMethod: distanceInfo.distanceCalculationMethod,
      discountPaise,
      paymentMode: 'ADVANCE',
    });

    const validHours = Math.min(Math.max(params.validHours ?? 72, 1), 336);
    const validUntil = new Date(now.getTime() + validHours * 3_600_000);
    const quotedItems: QuotationItemDoc[] = revisedLineItems.map((li) => ({ ...li }));

    const updated = await QuotationModel.findOneAndUpdate(
      { _id: quotation._id, vendorId: params.vendorId, status: quotation.status },
      {
        $set: {
          items: quotedItems,
          priceSnapshot,
          vendorResponseNotes: params.vendorResponseNotes?.trim() || '',
          validUntil,
          status: 'QUOTED',
        },
        $push: {
          revisionHistory: {
            revisionNumber: nextRevision,
            status: 'QUOTED',
            actorUserId: new Types.ObjectId(params.vendorUserId),
            actorRole: 'VENDOR',
            items: quotedItems,
            priceSnapshot,
            validUntil,
            note: params.vendorResponseNotes?.trim() || 'Vendor issued revised pricing quotation',
            createdAt: now,
          },
        },
      },
      { session, new: true },
    );

    if (!updated) {
      throw new ConflictError('Quotation modified concurrently', 'CONCURRENT_QUOTATION_UPDATE');
    }

    await enqueueOutboxEvent({
      eventType: 'QUOTATION_RESPONDED',
      aggregateType: 'Quotation',
      aggregateId: updated._id.toString(),
      payload: {
        quotationId: updated._id.toString(),
        quotationNumber: updated.quotationNumber,
        grandTotalPaise: priceSnapshot.grandTotalPaise,
        validUntil: validUntil.toISOString(),
      },
      session,
    });

    await recordAuditLog({
      actorId: params.vendorUserId,
      actorRole: 'VENDOR',
      action: 'QUOTATION_RESPONDED',
      entityType: 'Quotation',
      entityId: updated._id.toString(),
      afterState: {
        revisionNumber: nextRevision,
        grandTotalPaise: priceSnapshot.grandTotalPaise,
        discountPaise,
      },
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      session,
    });

    return updated.toJSON();
  });
}

export async function rejectCustomerQuotation(params: {
  quotationId: string;
  customerId: string;
  reason?: string;
  requestId?: string;
  ipAddress?: string;
}) {
  const now = new Date();
  return runWithRetryTransaction(async (session) => {
    const quotation = await QuotationModel.findOne({
      _id: new Types.ObjectId(params.quotationId),
      customerId: new Types.ObjectId(params.customerId),
    }).session(session);

    if (!quotation) {
      throw new NotFoundError('Quotation not found', 'QUOTATION_NOT_FOUND');
    }
    if (quotation.status !== 'REQUESTED' && quotation.status !== 'QUOTED') {
      throw new ConflictError(
        `Quotation in status ${quotation.status} cannot be rejected.`,
        'INVALID_QUOTATION_STATE',
      );
    }

    const updated = await QuotationModel.findOneAndUpdate(
      { _id: quotation._id, status: quotation.status },
      {
        $set: { status: 'REJECTED_BY_CUSTOMER' },
        $push: {
          revisionHistory: {
            revisionNumber: quotation.revisionHistory.length + 1,
            status: 'REJECTED_BY_CUSTOMER',
            actorUserId: new Types.ObjectId(params.customerId),
            actorRole: 'CUSTOMER',
            items: quotation.items,
            priceSnapshot: quotation.priceSnapshot,
            validUntil: quotation.validUntil,
            note: params.reason?.trim() || 'Rejected by customer',
            createdAt: now,
          },
        },
      },
      { session, new: true },
    );

    if (!updated) {
      throw new ConflictError('Quotation updated concurrently', 'CONCURRENT_QUOTATION_UPDATE');
    }

    await enqueueOutboxEvent({
      eventType: 'QUOTATION_REJECTED_BY_CUSTOMER',
      aggregateType: 'Quotation',
      aggregateId: updated._id.toString(),
      payload: { quotationId: updated._id.toString() },
      session,
    });

    await recordAuditLog({
      actorId: params.customerId,
      actorRole: 'CUSTOMER',
      action: 'QUOTATION_REJECTED',
      entityType: 'Quotation',
      entityId: updated._id.toString(),
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      session,
    });

    return updated.toJSON();
  });
}

export async function acceptCustomerQuotation(params: {
  quotationId: string;
  customerId: string;
  idempotencyKey: string;
  paymentMode: 'ADVANCE' | 'FULL';
  now?: Date;
  requestId?: string;
  ipAddress?: string;
}): Promise<{
  quotation: Record<string, unknown>;
  booking: Record<string, unknown>;
  replayed: boolean;
}> {
  const key = params.idempotencyKey.trim();
  if (!key || key.length > 160) {
    throw new BadRequestError(
      'Valid Idempotency-Key header is required',
      'MISSING_IDEMPOTENCY_KEY',
    );
  }

  const now = params.now ?? new Date();
  const requestHash = computeRequestFingerprint({
    quotationId: params.quotationId,
    paymentMode: params.paymentMode,
  });

  // Pre-compute distance outside transaction
  const preQuotation = await QuotationModel.findById(params.quotationId).lean();
  if (!preQuotation) {
    throw new NotFoundError('Quotation not found', 'QUOTATION_NOT_FOUND');
  }
  const [preVendor, preConfig] = await Promise.all([
    VendorModel.findById(preQuotation.vendorId).lean(),
    PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean(),
  ]);
  if (!preVendor || preVendor.approvalStatus !== 'APPROVED' || !preVendor.isActive) {
    throw new ConflictError('Vendor is unavailable or suspended.', 'VENDOR_UNAVAILABLE');
  }

  const distanceInfo = computeDeliveryDistanceForVendor({
    vendorCoordinates: preVendor.location.coordinates,
    venueCoordinates: preQuotation.eventDetails.venueLocation.coordinates,
    serviceRadiusKm: preVendor.serviceRadiusKm,
    roadDetourMultiplierBps: preConfig?.roadDetourMultiplierBps ?? 12500,
  });

  return runWithRetryTransaction(async (session) => {
    const customerObjId = new Types.ObjectId(params.customerId);
    const existingIdem = await IdempotencyRecordModel.findOne({
      scope: 'QUOTATION_ACCEPT',
      userId: customerObjId,
      key,
    }).session(session);

    if (existingIdem) {
      if (existingIdem.requestHash !== requestHash) {
        throw new AppError(
          422,
          'IDEMPOTENCY_MISMATCH',
          'This Idempotency-Key was already used with different quotation acceptance parameters.',
        );
      }
      return {
        quotation: existingIdem.responseBody.quotation as Record<string, unknown>,
        booking: existingIdem.responseBody.booking as Record<string, unknown>,
        replayed: true,
      };
    }

    const quotation = await QuotationModel.findOne({
      _id: new Types.ObjectId(params.quotationId),
      customerId: customerObjId,
    }).session(session);

    if (!quotation) {
      throw new NotFoundError('Quotation not found', 'QUOTATION_NOT_FOUND');
    }

    if (quotation.status !== 'QUOTED' || !quotation.priceSnapshot) {
      throw new ConflictError(
        `Only QUOTED quotations can be accepted (current status: ${quotation.status}).`,
        'INVALID_QUOTATION_STATE',
      );
    }

    if (quotation.validUntil && quotation.validUntil <= now) {
      throw new ConflictError(
        'This quotation has expired. Please request a revised quote from the vendor.',
        'QUOTATION_EXPIRED',
      );
    }

    const [vendor, config] = await Promise.all([
      VendorModel.findById(quotation.vendorId)
        .select('+pricingConfig.commissionRateBps')
        .session(session),
      PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).session(session),
    ]);

    if (!vendor || vendor.approvalStatus !== 'APPROVED' || !vendor.isActive) {
      throw new ConflictError('Vendor is unavailable or suspended.', 'VENDOR_UNAVAILABLE');
    }

    const owner = await UserModel.findById(vendor.userId).select('isActive').session(session);
    if (!owner || !owner.isActive) {
      throw new ConflictError('Vendor account is suspended.', 'VENDOR_UNAVAILABLE');
    }

    const effectiveConfig = config ?? {
      defaultCommissionBps: 1000,
      defaultAdvancePercent: 30,
      gstRateBps: 1800,
      pendingPaymentDeadlineMinutes: 15,
      maxBookingDurationDays: 30,
      maxAdvanceBookingDays: 365,
      cancellationRules: DEFAULT_CANCELLATION_RULES,
      taxAssumptionsNote: DEFAULT_TAX_NOTE,
    };

    const vendorTimezone = vendor.timezone || 'Asia/Kolkata';

    // Revalidate active catalog references & compute buffer date expansion through the shared booking engine
    const plan = await expandAndAggregateRequirements({
      vendorId: vendor._id,
      vendorTimezone,
      items: quotation.items.map((i) => ({
        itemType: i.itemType,
        sourceId: i.sourceId.toString(),
        quantity: i.quantity,
      })),
      eventStartDate: quotation.eventDetails.eventStartDate,
      eventEndDate: quotation.eventDetails.eventEndDate,
      maxBookingDurationDays: effectiveConfig.maxBookingDurationDays,
      maxAdvanceBookingDays: effectiveConfig.maxAdvanceBookingDays,
      now,
      session,
    });

    // Atomically reserve inventory (never bypasses the reservation engine!)
    await allocateInventoryAtomic({
      vendorId: vendor._id,
      requirements: plan.aggregatedRequirements,
      mode: 'CONFIRMED',
      now,
      session,
    });

    // Preserve vendor's agreed line prices & discount while recalculating advance/full split via BigInt pricing
    const agreedLineItems: BookingLineItemSnapshot[] = quotation.items.map((i) => ({
      itemType: i.itemType,
      sourceId: i.sourceId,
      nameSnapshot: i.nameSnapshot,
      quantity: i.quantity,
      unitDailyRatePaise: i.unitDailyRatePaise,
      lineRentalPaise: i.lineRentalPaise,
      installationChargePaise: i.installationChargePaise,
      securityDepositPaise: i.securityDepositPaise,
    }));

    const finalPriceSnapshot: BookingPriceSnapshot = computeAuthoritativeBookingPricing({
      vendor,
      config: effectiveConfig,
      lineItems: agreedLineItems,
      deliveryDistanceMeters: distanceInfo.deliveryDistanceMeters,
      distanceCalculationMethod: distanceInfo.distanceCalculationMethod,
      discountPaise: quotation.priceSnapshot.discountPaise,
      paymentMode: params.paymentMode,
    });

    const paymentDeadlineAt = new Date(
      now.getTime() + (effectiveConfig.pendingPaymentDeadlineMinutes ?? 15) * 60_000,
    );

    const [createdBooking] = await BookingModel.create(
      [
        {
          bookingNumber: generateConvertedBookingNumber(),
          idempotencyKey: `quote-${quotation._id.toString()}-${key}`,
          customerId: customerObjId,
          vendorId: vendor._id,
          vendorTimezone,
          quotationId: quotation._id,
          holdId: null,
          eventDetails: {
            eventType: quotation.eventDetails.eventType,
            eventStartDate: quotation.eventDetails.eventStartDate,
            eventEndDate: quotation.eventDetails.eventEndDate,
            rentalDays: plan.rentalDays,
            venueAddress: quotation.eventDetails.venueAddress,
            venueLocation: quotation.eventDetails.venueLocation,
            contactPhone: quotation.eventDetails.contactPhone,
            notes: quotation.eventDetails.customerNotes,
          },
          lineItems: agreedLineItems,
          allocatedEquipment: plan.aggregatedRequirements.map((r) => ({
            equipmentId: r.equipmentId,
            aggregatedQuantity: r.aggregatedQuantity,
            setupBufferDays: r.setupBufferDays,
            pickupBufferDays: r.pickupBufferDays,
            allocationStartDate: r.allocationStartDate,
            allocationEndDate: r.allocationEndDate,
            allocationDates: r.allocationDates,
          })),
          priceSnapshot: finalPriceSnapshot,
          policySnapshot: {
            cancellationRules: effectiveConfig.cancellationRules,
            vendorApprovalSlaHours: vendor.pricingConfig?.approvalSlaHours ?? 12,
            taxTreatmentNote: effectiveConfig.taxAssumptionsNote,
          },
          depositAccounting: {
            collectedPaise: 0,
            deductedPaise: 0,
            refundedPaise: 0,
            status: finalPriceSnapshot.securityDepositPaise > 0 ? 'PENDING' : 'NOT_APPLICABLE',
          },
          paidAmountPaise: 0,
          refundedAmountPaise: 0,
          paymentStatus: 'UNPAID',
          status: 'PENDING_PAYMENT',
          inventoryState: 'ALLOCATED',
          paymentDeadlineAt,
          vendorApprovalDeadlineAt: null,
          statusHistory: [
            {
              status: 'PENDING_PAYMENT',
              changedByUserId: customerObjId,
              changedByRole: 'CUSTOMER',
              reason: `Converted from quotation ${quotation.quotationNumber}`,
              timestamp: now,
            },
          ],
        },
      ],
      { session },
    );

    const updatedQuotation = await QuotationModel.findOneAndUpdate(
      { _id: quotation._id, status: 'QUOTED' },
      {
        $set: {
          status: 'CONVERTED',
          convertedBookingId: createdBooking._id,
        },
        $push: {
          revisionHistory: {
            revisionNumber: quotation.revisionHistory.length + 1,
            status: 'CONVERTED',
            actorUserId: customerObjId,
            actorRole: 'CUSTOMER',
            items: quotation.items,
            priceSnapshot: finalPriceSnapshot,
            validUntil: quotation.validUntil,
            note: `Accepted & converted to booking ${createdBooking.bookingNumber}`,
            createdAt: now,
          },
        },
      },
      { session, new: true },
    );

    if (!updatedQuotation) {
      throw new ConflictError('Quotation modified concurrently', 'CONCURRENT_QUOTATION_UPDATE');
    }

    const quotationJson = updatedQuotation.toJSON() as Record<string, unknown>;
    const bookingJson = createdBooking.toJSON() as Record<string, unknown>;

    await IdempotencyRecordModel.create(
      [
        {
          scope: 'QUOTATION_ACCEPT',
          key,
          userId: customerObjId,
          requestHash,
          responseStatus: 201,
          responseBody: { quotation: quotationJson, booking: bookingJson },
          expiresAt: new Date(now.getTime() + 24 * 60 * 60_000),
        },
      ],
      { session },
    );

    await Promise.all([
      enqueueOutboxEvent({
        eventType: 'QUOTATION_CONVERTED',
        aggregateType: 'Quotation',
        aggregateId: updatedQuotation._id.toString(),
        payload: {
          quotationId: updatedQuotation._id.toString(),
          bookingId: createdBooking._id.toString(),
          bookingNumber: createdBooking.bookingNumber,
        },
        session,
      }),
      enqueueOutboxEvent({
        eventType: 'BOOKING_CREATED',
        aggregateType: 'Booking',
        aggregateId: createdBooking._id.toString(),
        payload: {
          bookingId: createdBooking._id.toString(),
          bookingNumber: createdBooking.bookingNumber,
          quotationId: updatedQuotation._id.toString(),
        },
        session,
      }),
      recordAuditLog({
        actorId: params.customerId,
        actorRole: 'CUSTOMER',
        action: 'QUOTATION_ACCEPTED_CONVERTED',
        entityType: 'Quotation',
        entityId: updatedQuotation._id.toString(),
        afterState: {
          bookingId: createdBooking._id.toString(),
          bookingNumber: createdBooking.bookingNumber,
        },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
        session,
      }),
    ]);

    return {
      quotation: quotationJson,
      booking: bookingJson,
      replayed: false,
    };
  });
}

export type { QuotationDoc };
