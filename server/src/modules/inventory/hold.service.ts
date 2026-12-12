import { Types } from 'mongoose';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/AppError';
import { runWithRetryTransaction } from '../../utils/transaction';
import { recordAuditLog } from '../audit/audit.service';
import { enqueueOutboxEvent } from '../outbox/outbox.service';
import { PlatformConfigModel } from '../platformConfig/platformConfig.model';
import { UserModel } from '../users/user.model';
import { VendorModel } from '../vendors/vendor.model';
import {
  allocateInventoryAtomic,
  expandAndAggregateRequirements,
  releaseAllocatedStockAtomic,
  RequestedOrderItemInput,
} from './inventoryEngine.service';
import { InventoryHoldModel } from './inventoryHold.model';

export async function createCustomerInventoryHold(params: {
  customerId: string;
  vendorId: string;
  eventStartDate: string;
  eventEndDate: string;
  items: RequestedOrderItemInput[];
  now?: Date;
  requestId?: string;
}) {
  const now = params.now ?? new Date();

  return runWithRetryTransaction(async (session) => {
    const [vendor, config] = await Promise.all([
      VendorModel.findById(params.vendorId).session(session),
      PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).session(session),
    ]);

    if (!vendor || vendor.approvalStatus !== 'APPROVED' || !vendor.isActive) {
      throw new NotFoundError('Selected vendor is unavailable or suspended.', 'VENDOR_UNAVAILABLE');
    }

    const owner = await UserModel.findById(vendor.userId).select('isActive').session(session);
    if (!owner || !owner.isActive) {
      throw new ForbiddenError(
        'Selected vendor account is currently inactive.',
        'VENDOR_UNAVAILABLE',
      );
    }

    const holdMinutes = config?.holdDurationMinutes ?? 15;
    const vendorTimezone = vendor.timezone || 'Asia/Kolkata';

    const plan = await expandAndAggregateRequirements({
      vendorId: vendor._id,
      vendorTimezone,
      items: params.items,
      eventStartDate: params.eventStartDate,
      eventEndDate: params.eventEndDate,
      maxBookingDurationDays: config?.maxBookingDurationDays ?? 30,
      maxAdvanceBookingDays: config?.maxAdvanceBookingDays ?? 365,
      now,
      session,
    });

    await allocateInventoryAtomic({
      vendorId: vendor._id,
      requirements: plan.aggregatedRequirements,
      mode: 'HOLD',
      now,
      session,
    });

    const expiresAt = new Date(now.getTime() + holdMinutes * 60_000);
    const [hold] = await InventoryHoldModel.create(
      [
        {
          customerId: new Types.ObjectId(params.customerId),
          vendorId: vendor._id,
          vendorTimezone,
          eventStartDate: params.eventStartDate,
          eventEndDate: params.eventEndDate,
          allocatedItems: plan.aggregatedRequirements.map((r) => ({
            equipmentId: r.equipmentId,
            aggregatedQuantity: r.aggregatedQuantity,
            setupBufferDays: r.setupBufferDays,
            pickupBufferDays: r.pickupBufferDays,
            allocationStartDate: r.allocationStartDate,
            allocationEndDate: r.allocationEndDate,
            allocationDates: r.allocationDates,
          })),
          status: 'ACTIVE',
          inventoryState: 'HELD',
          expiresAt,
          releasedAt: null,
        },
      ],
      { session },
    );

    await enqueueOutboxEvent({
      eventType: 'HOLD_CREATED',
      aggregateType: 'InventoryHold',
      aggregateId: hold._id.toString(),
      payload: {
        holdId: hold._id.toString(),
        customerId: params.customerId,
        vendorId: vendor._id.toString(),
        expiresAt: expiresAt.toISOString(),
      },
      session,
    });

    return {
      holdId: hold._id.toString(),
      vendorId: vendor._id.toString(),
      vendorTimezone,
      eventStartDate: hold.eventStartDate,
      eventEndDate: hold.eventEndDate,
      allocatedItems: hold.allocatedItems.map((i) => ({
        equipmentId: i.equipmentId.toString(),
        aggregatedQuantity: i.aggregatedQuantity,
        setupBufferDays: i.setupBufferDays,
        pickupBufferDays: i.pickupBufferDays,
        allocationStartDate: i.allocationStartDate,
        allocationEndDate: i.allocationEndDate,
        allocationDates: i.allocationDates,
      })),
      status: hold.status,
      expiresAt: hold.expiresAt,
      holdDurationMinutes: holdMinutes,
    };
  });
}

export async function getCustomerInventoryHold(holdId: string, customerId: string) {
  const hold = await InventoryHoldModel.findById(holdId).lean();
  if (!hold || hold.customerId.toString() !== customerId) {
    throw new NotFoundError('Inventory hold not found', 'HOLD_NOT_FOUND');
  }

  return {
    holdId: hold._id.toString(),
    vendorId: hold.vendorId.toString(),
    vendorTimezone: hold.vendorTimezone,
    eventStartDate: hold.eventStartDate,
    eventEndDate: hold.eventEndDate,
    allocatedItems: hold.allocatedItems,
    status: hold.status,
    inventoryState: hold.inventoryState,
    expiresAt: hold.expiresAt,
    isExpired: hold.status === 'ACTIVE' && new Date() >= new Date(hold.expiresAt),
  };
}

export async function releaseCustomerInventoryHold(params: {
  holdId: string;
  customerId: string;
  now?: Date;
  requestId?: string;
}) {
  const now = params.now ?? new Date();

  return runWithRetryTransaction(async (session) => {
    const existing = await InventoryHoldModel.findById(params.holdId).session(session);
    if (!existing || existing.customerId.toString() !== params.customerId) {
      throw new NotFoundError('Inventory hold not found', 'HOLD_NOT_FOUND');
    }

    if (existing.status === 'CONVERTED') {
      throw new ConflictError(
        'Inventory hold has already been converted into a booking and cannot be released directly.',
        'HOLD_ALREADY_CONVERTED',
      );
    }

    // Idempotent safe return if already released or expired
    if (existing.status === 'RELEASED' || existing.status === 'EXPIRED') {
      return {
        holdId: existing._id.toString(),
        status: existing.status,
        inventoryState: existing.inventoryState,
        alreadyReleased: true,
      };
    }

    const claimed = await InventoryHoldModel.findOneAndUpdate(
      {
        _id: existing._id,
        customerId: new Types.ObjectId(params.customerId),
        status: 'ACTIVE',
        inventoryState: 'HELD',
      },
      {
        $set: {
          status: existing.expiresAt <= now ? 'EXPIRED' : 'RELEASED',
          inventoryState: 'RELEASED',
          releasedAt: now,
        },
      },
      { session, new: true },
    );

    if (!claimed) {
      return {
        holdId: existing._id.toString(),
        status: existing.status,
        inventoryState: existing.inventoryState,
        alreadyReleased: true,
      };
    }

    await releaseAllocatedStockAtomic({
      items: claimed.allocatedItems.map((i) => ({
        equipmentId: i.equipmentId,
        aggregatedQuantity: i.aggregatedQuantity,
        allocationDates: i.allocationDates,
      })),
      releaseType: 'HELD',
      session,
    });

    await enqueueOutboxEvent({
      eventType: claimed.status === 'EXPIRED' ? 'HOLD_EXPIRED' : 'HOLD_RELEASED',
      aggregateType: 'InventoryHold',
      aggregateId: claimed._id.toString(),
      payload: {
        holdId: claimed._id.toString(),
        customerId: params.customerId,
        vendorId: claimed.vendorId.toString(),
      },
      session,
    });

    await recordAuditLog({
      actorId: params.customerId,
      actorRole: 'CUSTOMER',
      action: 'INVENTORY_HOLD_RELEASED',
      entityType: 'InventoryHold',
      entityId: claimed._id.toString(),
      afterState: { status: claimed.status, inventoryState: claimed.inventoryState },
      requestId: params.requestId,
      session,
    });

    return {
      holdId: claimed._id.toString(),
      status: claimed.status,
      inventoryState: claimed.inventoryState,
      alreadyReleased: false,
    };
  });
}
