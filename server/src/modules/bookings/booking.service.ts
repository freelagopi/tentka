import crypto from 'crypto';
import { ClientSession, Types } from 'mongoose';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/AppError';
import { runWithRetryTransaction } from '../../utils/transaction';
import { recordAuditLog } from '../audit/audit.service';
import {
  allocateInventoryAtomic,
  convertHoldToConfirmedAtomic,
  expandAndAggregateRequirements,
  releaseAllocatedStockAtomic,
  RequestedOrderItemInput,
} from '../inventory/inventoryEngine.service';
import { computeBatchAvailability } from '../inventory/inventoryRead.service';
import { EquipmentModel } from '../equipment/equipment.model';
import { enqueueOutboxEvent } from '../outbox/outbox.service';
import { PlatformConfigModel } from '../platformConfig/platformConfig.model';
import { UserModel } from '../users/user.model';
import { VendorModel } from '../vendors/vendor.model';
import { BookingDoc, BookingModel, BookingStatus } from './booking.model';
import { IdempotencyRecordModel } from './idempotencyRecord.model';
import {
  computeAuthoritativeBookingPricing,
  computeDeliveryDistanceForVendor,
} from './pricing.service';

export function computeRequestFingerprint(payload: unknown): string {
  const canonical = JSON.stringify(payload);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function generateBookingNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TK-${datePart}-${rand}`;
}

export async function previewBookingQuote(params: {
  vendorId: string;
  eventStartDate: string;
  eventEndDate: string;
  items: RequestedOrderItemInput[];
  venueCoordinates: [number, number];
  paymentMode: 'ADVANCE' | 'FULL';
  discountPaise?: number;
}) {
  const [vendor, config] = await Promise.all([
    VendorModel.findById(params.vendorId).select('+pricingConfig.commissionRateBps').lean(),
    PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean(),
  ]);

  if (!vendor || vendor.approvalStatus !== 'APPROVED' || !vendor.isActive) {
    throw new NotFoundError('Approved vendor not found', 'VENDOR_UNAVAILABLE');
  }

  const distanceInfo = computeDeliveryDistanceForVendor({
    vendorCoordinates: vendor.location.coordinates,
    venueCoordinates: params.venueCoordinates,
    serviceRadiusKm: vendor.serviceRadiusKm,
    roadDetourMultiplierBps: config?.roadDetourMultiplierBps ?? 12500,
  });

  const plan = await expandAndAggregateRequirements({
    vendorId: vendor._id,
    vendorTimezone: vendor.timezone || 'Asia/Kolkata',
    items: params.items,
    eventStartDate: params.eventStartDate,
    eventEndDate: params.eventEndDate,
    maxBookingDurationDays: config?.maxBookingDurationDays ?? 30,
    maxAdvanceBookingDays: config?.maxAdvanceBookingDays ?? 365,
  });

  // Informational availability snapshot
  const eqDocs = await EquipmentModel.find({
    _id: { $in: plan.aggregatedRequirements.map((r) => r.equipmentId) },
  }).lean();
  const eqMap = new Map(eqDocs.map((e) => [e._id.toString(), e]));
  const batch = await computeBatchAvailability({
    items: plan.aggregatedRequirements.map((r) => {
      const e = eqMap.get(r.equipmentId.toString())!;
      return {
        _id: r.equipmentId,
        totalQuantity: e.totalQuantity,
        minOrderQuantity: e.minOrderQuantity,
        isAvailable: e.isAvailable,
        isDeleted: e.isDeleted,
        setupBufferDays: r.setupBufferDays,
        pickupBufferDays: r.pickupBufferDays,
      };
    }),
    vendorTimezone: vendor.timezone || 'Asia/Kolkata',
    startDate: params.eventStartDate,
    endDate: params.eventEndDate,
  });

  const availabilityChecks = plan.aggregatedRequirements.map((r) => {
    const avail = batch.get(r.equipmentId.toString());
    const availableQuantity = avail?.availableQuantity ?? 0;
    return {
      equipmentId: r.equipmentId.toString(),
      name: r.name,
      requiredQuantity: r.aggregatedQuantity,
      availableQuantity,
      isSufficient: availableQuantity >= r.aggregatedQuantity,
      allocationStartDate: r.allocationStartDate,
      allocationEndDate: r.allocationEndDate,
    };
  });

  const effectiveConfig = config ?? {
    defaultCommissionBps: 1000,
    defaultAdvancePercent: 30,
    gstRateBps: 1800,
    cancellationRules: [
      { hoursBeforeEvent: 168, refundPercent: 90 },
      { hoursBeforeEvent: 72, refundPercent: 50 },
      { hoursBeforeEvent: 0, refundPercent: 0 },
    ],
    taxAssumptionsNote:
      'Unresolved Business Assumption: GST treatment awaits final CA/tax sign-off prior to Phase 7 financial activation.',
  };

  const priceSnapshot = computeAuthoritativeBookingPricing({
    vendor,
    config: effectiveConfig,
    lineItems: plan.lineItems,
    deliveryDistanceMeters: distanceInfo.deliveryDistanceMeters,
    distanceCalculationMethod: distanceInfo.distanceCalculationMethod,
    discountPaise: params.discountPaise ?? 0,
    paymentMode: params.paymentMode,
  });

  return {
    vendor: {
      _id: vendor._id.toString(),
      businessName: vendor.businessName,
      slug: vendor.slug,
      timezone: vendor.timezone || 'Asia/Kolkata',
    },
    rentalDays: plan.rentalDays,
    eventStartDate: params.eventStartDate,
    eventEndDate: params.eventEndDate,
    lineItems: plan.lineItems,
    aggregatedEquipmentCount: plan.aggregatedRequirements.length,
    availabilityChecks,
    allItemsAvailable: availabilityChecks.every((c) => c.isSufficient),
    priceSnapshot,
    policySnapshot: {
      cancellationRules: effectiveConfig.cancellationRules,
      vendorApprovalSlaHours: vendor.pricingConfig?.approvalSlaHours ?? 12,
      taxTreatmentNote: effectiveConfig.taxAssumptionsNote,
    },
    informational: true,
  };
}

export interface CreateBookingParams {
  customerId: string;
  idempotencyKey: string;
  vendorId: string;
  eventType: string;
  eventStartDate: string;
  eventEndDate: string;
  venueAddress: string;
  venueCoordinates: [number, number];
  contactPhone: string;
  notes?: string;
  paymentMode: 'ADVANCE' | 'FULL';
  items: RequestedOrderItemInput[];
  holdId?: string;
  now?: Date;
  requestId?: string;
  ipAddress?: string;
}

export async function createCustomerBooking(params: CreateBookingParams): Promise<{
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
    vendorId: params.vendorId,
    eventType: params.eventType,
    eventStartDate: params.eventStartDate,
    eventEndDate: params.eventEndDate,
    venueAddress: params.venueAddress,
    venueCoordinates: params.venueCoordinates,
    contactPhone: params.contactPhone,
    notes: params.notes ?? '',
    paymentMode: params.paymentMode,
    items: params.items,
    holdId: params.holdId ?? null,
  });

  // Compute delivery distance BEFORE starting MongoDB transaction (strict zero external calls inside txn)
  const [preVendor, preConfig] = await Promise.all([
    VendorModel.findById(params.vendorId).lean(),
    PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean(),
  ]);
  if (!preVendor || preVendor.approvalStatus !== 'APPROVED' || !preVendor.isActive) {
    throw new NotFoundError('Selected vendor is unavailable or suspended.', 'VENDOR_UNAVAILABLE');
  }

  const distanceInfo = computeDeliveryDistanceForVendor({
    vendorCoordinates: preVendor.location.coordinates,
    venueCoordinates: params.venueCoordinates,
    serviceRadiusKm: preVendor.serviceRadiusKm,
    roadDetourMultiplierBps: preConfig?.roadDetourMultiplierBps ?? 12500,
  });

  return runWithRetryTransaction(async (session) => {
    const userObjId = new Types.ObjectId(params.customerId);
    const existingIdem = await IdempotencyRecordModel.findOne({
      scope: 'BOOKING',
      userId: userObjId,
      key,
    }).session(session);

    if (existingIdem) {
      if (existingIdem.requestHash !== requestHash) {
        throw new AppError(
          422,
          'IDEMPOTENCY_MISMATCH',
          'This Idempotency-Key was already used with a different booking payload.',
        );
      }
      return {
        booking: existingIdem.responseBody.booking as Record<string, unknown>,
        replayed: true,
      };
    }

    const [vendor, config] = await Promise.all([
      VendorModel.findById(params.vendorId)
        .select('+pricingConfig.commissionRateBps')
        .session(session),
      PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).session(session),
    ]);

    if (!vendor || vendor.approvalStatus !== 'APPROVED' || !vendor.isActive) {
      throw new ConflictError('Vendor is no longer active or approved.', 'VENDOR_UNAVAILABLE');
    }

    const owner = await UserModel.findById(vendor.userId).select('isActive').session(session);
    if (!owner || !owner.isActive) {
      throw new ConflictError('Vendor account is suspended.', 'VENDOR_UNAVAILABLE');
    }

    const effectiveConfig = config ?? {
      defaultCommissionBps: 1000,
      defaultAdvancePercent: 30,
      gstRateBps: 1800,
      holdDurationMinutes: 15,
      pendingPaymentDeadlineMinutes: 15,
      defaultVendorApprovalSlaHours: 12,
      maxBookingDurationDays: 30,
      maxAdvanceBookingDays: 365,
      roadDetourMultiplierBps: 12500,
      cancellationRules: [
        { hoursBeforeEvent: 168, refundPercent: 90 },
        { hoursBeforeEvent: 72, refundPercent: 50 },
        { hoursBeforeEvent: 0, refundPercent: 0 },
      ],
      taxAssumptionsNote:
        'Unresolved Business Assumption: GST treatment awaits final CA/tax sign-off prior to Phase 7 financial activation.',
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

    let convertedHoldId: Types.ObjectId | null = null;
    if (params.holdId) {
      const convertedHold = await convertHoldToConfirmedAtomic({
        holdId: params.holdId,
        customerId: userObjId,
        vendorId: vendor._id,
        now,
        session,
      });

      // Ensure held items match submitted cart requirements exactly
      const expectedSorted = plan.aggregatedRequirements.map((r) => ({
        id: r.equipmentId.toString(),
        qty: r.aggregatedQuantity,
        dates: r.allocationDates.join(','),
      }));
      const heldSorted = [...convertedHold.allocatedItems]
        .sort((a, b) => a.equipmentId.toString().localeCompare(b.equipmentId.toString()))
        .map((h) => ({
          id: h.equipmentId.toString(),
          qty: h.aggregatedQuantity,
          dates: [...h.allocationDates].sort().join(','),
        }));

      if (JSON.stringify(expectedSorted) !== JSON.stringify(heldSorted)) {
        throw new ConflictError(
          'Submitted items or dates do not match the active inventory hold.',
          'HOLD_ITEMS_MISMATCH',
        );
      }
      convertedHoldId = convertedHold._id;
    } else {
      await allocateInventoryAtomic({
        vendorId: vendor._id,
        requirements: plan.aggregatedRequirements,
        mode: 'CONFIRMED',
        now,
        session,
      });
    }

    const priceSnapshot = computeAuthoritativeBookingPricing({
      vendor,
      config: effectiveConfig,
      lineItems: plan.lineItems,
      deliveryDistanceMeters: distanceInfo.deliveryDistanceMeters,
      distanceCalculationMethod: distanceInfo.distanceCalculationMethod,
      discountPaise: 0,
      paymentMode: params.paymentMode,
    });

    const policySnapshot = {
      cancellationRules: effectiveConfig.cancellationRules,
      vendorApprovalSlaHours: vendor.pricingConfig?.approvalSlaHours ?? 12,
      taxTreatmentNote: effectiveConfig.taxAssumptionsNote,
    };

    const paymentDeadlineAt = new Date(
      now.getTime() + (effectiveConfig.pendingPaymentDeadlineMinutes ?? 15) * 60_000,
    );

    const [created] = await BookingModel.create(
      [
        {
          bookingNumber: generateBookingNumber(),
          idempotencyKey: key,
          customerId: userObjId,
          vendorId: vendor._id,
          vendorTimezone,
          quotationId: null,
          holdId: convertedHoldId,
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
            notes: params.notes ?? '',
          },
          lineItems: plan.lineItems,
          allocatedEquipment: plan.aggregatedRequirements.map((r) => ({
            equipmentId: r.equipmentId,
            aggregatedQuantity: r.aggregatedQuantity,
            setupBufferDays: r.setupBufferDays,
            pickupBufferDays: r.pickupBufferDays,
            allocationStartDate: r.allocationStartDate,
            allocationEndDate: r.allocationEndDate,
            allocationDates: r.allocationDates,
          })),
          priceSnapshot,
          policySnapshot,
          depositAccounting: {
            collectedPaise: 0,
            deductedPaise: 0,
            refundedPaise: 0,
            status: priceSnapshot.securityDepositPaise > 0 ? 'PENDING' : 'NOT_APPLICABLE',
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
              changedByUserId: userObjId,
              changedByRole: 'CUSTOMER',
              reason: 'Booking created and inventory allocated awaiting Phase 7 payment capture',
              timestamp: now,
            },
          ],
        },
      ],
      { session },
    );

    const bookingJson = created.toJSON() as Record<string, unknown>;

    await IdempotencyRecordModel.create(
      [
        {
          scope: 'BOOKING',
          key,
          userId: userObjId,
          requestHash,
          responseStatus: 201,
          responseBody: { booking: bookingJson },
          expiresAt: new Date(now.getTime() + 24 * 60 * 60_000),
        },
      ],
      { session },
    );

    await enqueueOutboxEvent({
      eventType: 'BOOKING_CREATED',
      aggregateType: 'Booking',
      aggregateId: created._id.toString(),
      payload: {
        bookingId: created._id.toString(),
        bookingNumber: created.bookingNumber,
        customerId: params.customerId,
        vendorId: vendor._id.toString(),
        grandTotalPaise: priceSnapshot.grandTotalPaise,
        paymentDeadlineAt: paymentDeadlineAt.toISOString(),
      },
      session,
    });

    await recordAuditLog({
      actorId: params.customerId,
      actorRole: 'CUSTOMER',
      action: 'BOOKING_CREATED',
      entityType: 'Booking',
      entityId: created._id.toString(),
      afterState: {
        bookingNumber: created.bookingNumber,
        status: created.status,
        inventoryState: created.inventoryState,
        grandTotalPaise: priceSnapshot.grandTotalPaise,
      },
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      session,
    });

    return {
      booking: bookingJson,
      replayed: false,
    };
  });
}

export async function listCustomerBookings(params: {
  customerId: string;
  status?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {
    customerId: new Types.ObjectId(params.customerId),
  };
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    BookingModel.find(filter)
      .populate('vendorId', 'businessName slug address.city address.state contactPhone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    BookingModel.countDocuments(filter),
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

export async function getScopedBookingDetail(params: {
  bookingId: string;
  actorUserId: string;
  actorRole: 'CUSTOMER' | 'VENDOR' | 'SUPER_ADMIN';
  actorVendorId?: string;
}) {
  const booking = await BookingModel.findById(params.bookingId)
    .populate('vendorId', 'businessName slug address.city address.state contactPhone timezone')
    .populate('customerId', 'fullName email phone')
    .lean();

  if (!booking) {
    throw new NotFoundError('Booking not found', 'BOOKING_NOT_FOUND');
  }

  const custId =
    booking.customerId && typeof booking.customerId === 'object' && '_id' in booking.customerId
      ? (booking.customerId as { _id: Types.ObjectId })._id.toString()
      : String(booking.customerId);
  const vendId =
    booking.vendorId && typeof booking.vendorId === 'object' && '_id' in booking.vendorId
      ? (booking.vendorId as { _id: Types.ObjectId })._id.toString()
      : String(booking.vendorId);

  if (params.actorRole === 'CUSTOMER' && custId !== params.actorUserId) {
    throw new ForbiddenError(
      'You are not authorized to view this booking.',
      'FORBIDDEN_BOOKING_ACCESS',
    );
  }

  if (params.actorRole === 'VENDOR' && vendId !== params.actorVendorId) {
    throw new ForbiddenError(
      'Cross-vendor booking access denied.',
      'VENDOR_TENANT_ISOLATION_VIOLATION',
    );
  }

  return booking;
}

export async function cancelCustomerBooking(params: {
  bookingId: string;
  customerId: string;
  reason: string;
  now?: Date;
  requestId?: string;
}) {
  const now = params.now ?? new Date();

  return runWithRetryTransaction(async (session) => {
    const booking = await BookingModel.findById(params.bookingId).session(session);
    if (!booking || booking.customerId.toString() !== params.customerId) {
      throw new NotFoundError('Booking not found', 'BOOKING_NOT_FOUND');
    }

    if (!['PENDING_PAYMENT', 'AWAITING_VENDOR_APPROVAL', 'CONFIRMED'].includes(booking.status)) {
      throw new ConflictError(
        `Bookings in status ${booking.status} cannot be cancelled.`,
        'INVALID_CANCELLATION_STATE',
      );
    }

    const claimed = await BookingModel.findOneAndUpdate(
      {
        _id: booking._id,
        customerId: new Types.ObjectId(params.customerId),
        status: { $in: ['PENDING_PAYMENT', 'AWAITING_VENDOR_APPROVAL', 'CONFIRMED'] },
        inventoryState: 'ALLOCATED',
      },
      {
        $set: {
          status: 'CANCELLED',
          inventoryState: 'RELEASED',
        },
        $push: {
          statusHistory: {
            status: 'CANCELLED',
            changedByUserId: new Types.ObjectId(params.customerId),
            changedByRole: 'CUSTOMER',
            reason: params.reason,
            timestamp: now,
          },
        },
      },
      { session, new: true },
    );

    if (!claimed) {
      throw new ConflictError(
        'Booking state changed concurrently and could not be cancelled.',
        'BOOKING_CANCELLATION_CONFLICT',
      );
    }

    await releaseAllocatedStockAtomic({
      items: claimed.allocatedEquipment.map((e) => ({
        equipmentId: e.equipmentId,
        aggregatedQuantity: e.aggregatedQuantity,
        allocationDates: e.allocationDates,
      })),
      releaseType: 'CONFIRMED',
      session,
    });

    await enqueueOutboxEvent({
      eventType: 'BOOKING_CANCELLED',
      aggregateType: 'Booking',
      aggregateId: claimed._id.toString(),
      payload: {
        bookingId: claimed._id.toString(),
        bookingNumber: claimed.bookingNumber,
        customerId: params.customerId,
        vendorId: claimed.vendorId.toString(),
        reason: params.reason,
      },
      session,
    });

    await recordAuditLog({
      actorId: params.customerId,
      actorRole: 'CUSTOMER',
      action: 'BOOKING_CANCELLED',
      entityType: 'Booking',
      entityId: claimed._id.toString(),
      beforeState: { status: booking.status, inventoryState: 'ALLOCATED' },
      afterState: { status: 'CANCELLED', inventoryState: 'RELEASED' },
      metadata: { reason: params.reason },
      requestId: params.requestId,
      session,
    });

    return claimed.toJSON();
  });
}

export async function listVendorBookings(params: {
  vendorId: string;
  status?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {
    vendorId: new Types.ObjectId(params.vendorId),
  };
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    BookingModel.find(filter)
      .populate('customerId', 'fullName email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    BookingModel.countDocuments(filter),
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

export async function decideVendorBooking(params: {
  vendorId: string;
  vendorUserId: string;
  bookingId: string;
  decision: 'CONFIRMED' | 'REJECTED';
  reason?: string;
  now?: Date;
  requestId?: string;
}) {
  const now = params.now ?? new Date();

  return runWithRetryTransaction(async (session) => {
    const booking = await BookingModel.findById(params.bookingId).session(session);
    if (!booking) {
      throw new NotFoundError('Booking not found', 'BOOKING_NOT_FOUND');
    }

    if (booking.vendorId.toString() !== params.vendorId) {
      throw new ForbiddenError(
        'Cross-vendor booking decision denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    if (booking.status === 'EXPIRED' || booking.status === 'AUTO_REJECTED') {
      throw new ConflictError(
        `Cannot decide booking in ${booking.status} state.`,
        'BOOKING_EXPIRED',
      );
    }

    if (booking.status === 'PENDING_PAYMENT') {
      throw new ConflictError(
        'Payment verification (Phase 7) is required before a vendor can confirm an unpaid booking.',
        'PAYMENT_REQUIRED_BEFORE_APPROVAL',
      );
    }

    if (booking.status !== 'AWAITING_VENDOR_APPROVAL') {
      throw new ConflictError(
        `Booking status ${booking.status} is not awaiting vendor decision.`,
        'INVALID_BOOKING_STATE',
      );
    }

    if (booking.vendorApprovalDeadlineAt && now >= booking.vendorApprovalDeadlineAt) {
      throw new ConflictError(
        'Vendor approval deadline has elapsed; booking is queued for SLA auto-rejection.',
        'APPROVAL_DEADLINE_EXPIRED',
      );
    }

    if (params.decision === 'CONFIRMED') {
      const updated = await BookingModel.findOneAndUpdate(
        {
          _id: booking._id,
          vendorId: booking.vendorId,
          status: 'AWAITING_VENDOR_APPROVAL',
        },
        {
          $set: { status: 'CONFIRMED' },
          $push: {
            statusHistory: {
              status: 'CONFIRMED',
              changedByUserId: new Types.ObjectId(params.vendorUserId),
              changedByRole: 'VENDOR',
              reason: params.reason || 'Approved by vendor',
              timestamp: now,
            },
          },
        },
        { session, new: true },
      );

      if (!updated) {
        throw new ConflictError('Booking state changed concurrently', 'CONCURRENT_BOOKING_UPDATE');
      }

      await enqueueOutboxEvent({
        eventType: 'BOOKING_CONFIRMED',
        aggregateType: 'Booking',
        aggregateId: updated._id.toString(),
        payload: {
          bookingId: updated._id.toString(),
          bookingNumber: updated.bookingNumber,
          customerId: updated.customerId.toString(),
          vendorId: updated.vendorId.toString(),
        },
        session,
      });

      await recordAuditLog({
        actorId: params.vendorUserId,
        actorRole: 'VENDOR',
        action: 'VENDOR_BOOKING_CONFIRMED',
        entityType: 'Booking',
        entityId: updated._id.toString(),
        afterState: { status: 'CONFIRMED' },
        requestId: params.requestId,
        session,
      });

      return updated.toJSON();
    }

    // REJECTED -> claim ALLOCATED -> RELEASED atomically and restore confirmed stock
    const rejectReason = (params.reason || '').trim() || 'Rejected by vendor';
    const rejected = await BookingModel.findOneAndUpdate(
      {
        _id: booking._id,
        vendorId: booking.vendorId,
        status: 'AWAITING_VENDOR_APPROVAL',
        inventoryState: 'ALLOCATED',
      },
      {
        $set: {
          status: 'REJECTED',
          inventoryState: 'RELEASED',
        },
        $push: {
          statusHistory: {
            status: 'REJECTED',
            changedByUserId: new Types.ObjectId(params.vendorUserId),
            changedByRole: 'VENDOR',
            reason: rejectReason,
            timestamp: now,
          },
        },
      },
      { session, new: true },
    );

    if (!rejected) {
      throw new ConflictError('Booking state changed concurrently', 'CONCURRENT_BOOKING_UPDATE');
    }

    await releaseAllocatedStockAtomic({
      items: rejected.allocatedEquipment.map((e) => ({
        equipmentId: e.equipmentId,
        aggregatedQuantity: e.aggregatedQuantity,
        allocationDates: e.allocationDates,
      })),
      releaseType: 'CONFIRMED',
      session,
    });

    await enqueueOutboxEvent({
      eventType: 'BOOKING_REJECTED',
      aggregateType: 'Booking',
      aggregateId: rejected._id.toString(),
      payload: {
        bookingId: rejected._id.toString(),
        bookingNumber: rejected.bookingNumber,
        customerId: rejected.customerId.toString(),
        vendorId: rejected.vendorId.toString(),
        reason: rejectReason,
      },
      session,
    });

    await recordAuditLog({
      actorId: params.vendorUserId,
      actorRole: 'VENDOR',
      action: 'VENDOR_BOOKING_REJECTED',
      entityType: 'Booking',
      entityId: rejected._id.toString(),
      afterState: { status: 'REJECTED', inventoryState: 'RELEASED' },
      metadata: { reason: rejectReason },
      requestId: params.requestId,
      session,
    });

    return rejected.toJSON();
  });
}

const VENDOR_FULFILLMENT_TRANSITIONS: Record<string, BookingStatus[]> = {
  CONFIRMED: ['PREPARING'],
  PREPARING: ['DISPATCHED'],
  DISPATCHED: ['SETUP_COMPLETED'],
  SETUP_COMPLETED: ['EVENT_ACTIVE'],
  EVENT_ACTIVE: ['PICKUP_SCHEDULED'],
  PICKUP_SCHEDULED: ['COMPLETED'],
};

export async function updateVendorBookingFulfillment(params: {
  vendorId: string;
  vendorUserId: string;
  bookingId: string;
  nextStatus: BookingStatus;
  note?: string;
  requestId?: string;
}) {
  return runWithRetryTransaction(async (session) => {
    const booking = await BookingModel.findById(params.bookingId).session(session);
    if (!booking) {
      throw new NotFoundError('Booking not found', 'BOOKING_NOT_FOUND');
    }
    if (booking.vendorId.toString() !== params.vendorId) {
      throw new ForbiddenError(
        'Cross-vendor booking access denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    const allowed = VENDOR_FULFILLMENT_TRANSITIONS[booking.status] || [];
    if (!allowed.includes(params.nextStatus)) {
      throw new ConflictError(
        `Invalid fulfillment transition from ${booking.status} to ${params.nextStatus}.`,
        'INVALID_BOOKING_TRANSITION',
      );
    }

    const updated = await BookingModel.findOneAndUpdate(
      { _id: booking._id, vendorId: booking.vendorId, status: booking.status },
      {
        $set: { status: params.nextStatus },
        $push: {
          statusHistory: {
            status: params.nextStatus,
            changedByUserId: new Types.ObjectId(params.vendorUserId),
            changedByRole: 'VENDOR',
            reason: params.note || `Updated to ${params.nextStatus}`,
            timestamp: new Date(),
          },
        },
      },
      { session, new: true },
    );

    if (!updated) {
      throw new ConflictError('Booking changed concurrently', 'CONCURRENT_BOOKING_UPDATE');
    }

    await enqueueOutboxEvent({
      eventType: 'BOOKING_STATUS_UPDATED',
      aggregateType: 'Booking',
      aggregateId: updated._id.toString(),
      payload: {
        bookingId: updated._id.toString(),
        bookingNumber: updated.bookingNumber,
        status: updated.status,
      },
      session,
    });

    return updated.toJSON();
  });
}

export async function listAdminBookings(params: {
  q?: string;
  status?: string;
  inventoryState?: string;
  vendorId?: string;
  customerId?: string;
  page: number;
  limit: number;
}) {
  const filter: Record<string, unknown> = {};
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }
  if (params.inventoryState && params.inventoryState !== 'ALL') {
    filter.inventoryState = params.inventoryState;
  }
  if (params.vendorId) {
    filter.vendorId = new Types.ObjectId(params.vendorId);
  }
  if (params.customerId) {
    filter.customerId = new Types.ObjectId(params.customerId);
  }
  if (params.q && params.q.trim()) {
    const rx = new RegExp(params.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ bookingNumber: rx }, { 'eventDetails.eventType': rx }];
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total, countsAgg] = await Promise.all([
    BookingModel.find(filter)
      .populate('customerId', 'fullName email phone')
      .populate('vendorId', 'businessName slug address.city')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .lean(),
    BookingModel.countDocuments(filter),
    BookingModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const statusSummary: Record<string, number> = {};
  for (const row of countsAgg) {
    statusSummary[row._id] = row.count;
  }

  return {
    items,
    statusSummary,
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export { type BookingDoc, type ClientSession };
