import { ClientSession, Types } from 'mongoose';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/AppError';
import { calcLineRentalPaise } from '../../utils/money';
import { expandBufferRange, validateBookingDateWindow } from '../../utils/tzDates';
import { BookingLineItemSnapshot } from '../bookings/booking.model';
import { EquipmentModel } from '../equipment/equipment.model';
import { enqueueOutboxEvent } from '../outbox/outbox.service';
import { EventPackageModel } from '../packages/eventPackage.model';
import { InventoryAllocationModel } from './inventoryAllocation.model';
import { InventoryHoldModel } from './inventoryHold.model';

export interface RequestedOrderItemInput {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: string;
  quantity: number;
}

export interface AggregatedEquipmentRequirement {
  equipmentId: Types.ObjectId;
  name: string;
  aggregatedQuantity: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  allocationStartDate: string;
  allocationEndDate: string;
  allocationDates: string[];
}

export interface ExpandedOrderPlan {
  rentalDays: number;
  lineItems: BookingLineItemSnapshot[];
  aggregatedRequirements: AggregatedEquipmentRequirement[];
}

/**
 * Validates equipment & packages against vendor ownership & stock flags, expands packages,
 * merges duplicate SKUs (standalone + package), computes buffer date ranges, and sorts canonically.
 */
export async function expandAndAggregateRequirements(params: {
  vendorId: Types.ObjectId;
  vendorTimezone: string;
  items: RequestedOrderItemInput[];
  eventStartDate: string;
  eventEndDate: string;
  maxBookingDurationDays?: number;
  maxAdvanceBookingDays?: number;
  now?: Date;
  session?: ClientSession;
}): Promise<ExpandedOrderPlan> {
  const {
    vendorId,
    vendorTimezone,
    items,
    eventStartDate,
    eventEndDate,
    maxBookingDurationDays = 30,
    maxAdvanceBookingDays = 365,
    now = new Date(),
    session,
  } = params;

  if (!items || items.length === 0) {
    throw new BadRequestError('At least one equipment item or event package is required.');
  }

  const { rentalDays } = validateBookingDateWindow({
    eventStartDate,
    eventEndDate,
    vendorTimezone,
    maxBookingDurationDays,
    maxAdvanceBookingDays,
    now,
  });

  // Deduplicate identical (itemType, sourceId) line entries cleanly if submitted twice in UI
  const equipmentIdsToFetch = new Set<string>();
  const packageIdsToFetch = new Set<string>();
  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new BadRequestError('Item quantity must be a positive integer.');
    }
    if (item.itemType === 'EQUIPMENT') {
      equipmentIdsToFetch.add(item.sourceId);
    } else {
      packageIdsToFetch.add(item.sourceId);
    }
  }

  const packages =
    packageIdsToFetch.size > 0
      ? await EventPackageModel.find({
          _id: { $in: Array.from(packageIdsToFetch).map((id) => new Types.ObjectId(id)) },
          vendorId,
          isDeleted: false,
          isActive: true,
        }).session(session ?? null)
      : [];

  if (packages.length !== packageIdsToFetch.size) {
    throw new BadRequestError(
      'One or more selected event packages are unavailable or do not belong to this vendor.',
      'INVALID_PACKAGE_SELECTION',
    );
  }

  const packageMap = new Map(packages.map((p) => [p._id.toString(), p]));
  for (const pkg of packages) {
    if (!pkg.items || pkg.items.length === 0) {
      throw new BadRequestError(`Package "${pkg.name}" contains no equipment items.`);
    }
    for (const line of pkg.items) {
      equipmentIdsToFetch.add(line.equipmentId.toString());
    }
  }

  const equipmentList = await EquipmentModel.find({
    _id: { $in: Array.from(equipmentIdsToFetch).map((id) => new Types.ObjectId(id)) },
    vendorId,
    isDeleted: false,
    isAvailable: true,
  }).session(session ?? null);

  if (equipmentList.length !== equipmentIdsToFetch.size) {
    throw new BadRequestError(
      'One or more equipment items (or package components) are currently unavailable or archived.',
      'UNAVAILABLE_EQUIPMENT_SELECTION',
    );
  }

  const equipmentMap = new Map(equipmentList.map((e) => [e._id.toString(), e]));
  const lineItems: BookingLineItemSnapshot[] = [];
  const aggregatedMap = new Map<
    string,
    {
      equipmentId: Types.ObjectId;
      name: string;
      aggregatedQuantity: number;
      setupBufferDays: number;
      pickupBufferDays: number;
    }
  >();

  for (const reqItem of items) {
    if (reqItem.itemType === 'EQUIPMENT') {
      const eq = equipmentMap.get(reqItem.sourceId)!;
      if (reqItem.quantity < eq.minOrderQuantity) {
        throw new BadRequestError(
          `Minimum order quantity for "${eq.name}" is ${eq.minOrderQuantity} ${eq.unitLabel}(s).`,
          'MIN_ORDER_QUANTITY_NOT_MET',
        );
      }

      lineItems.push({
        itemType: 'EQUIPMENT',
        sourceId: eq._id,
        nameSnapshot: eq.name,
        quantity: reqItem.quantity,
        unitDailyRatePaise: eq.dailyRatePaise,
        lineRentalPaise: calcLineRentalPaise(reqItem.quantity, eq.dailyRatePaise, rentalDays),
        installationChargePaise: eq.installationChargePaise * reqItem.quantity,
        securityDepositPaise: eq.securityDepositPaise * reqItem.quantity,
      });

      const key = eq._id.toString();
      const existing = aggregatedMap.get(key);
      if (existing) {
        existing.aggregatedQuantity += reqItem.quantity;
        existing.setupBufferDays = Math.max(existing.setupBufferDays, eq.setupBufferDays);
        existing.pickupBufferDays = Math.max(existing.pickupBufferDays, eq.pickupBufferDays);
      } else {
        aggregatedMap.set(key, {
          equipmentId: eq._id,
          name: eq.name,
          aggregatedQuantity: reqItem.quantity,
          setupBufferDays: eq.setupBufferDays,
          pickupBufferDays: eq.pickupBufferDays,
        });
      }
    } else {
      const pkg = packageMap.get(reqItem.sourceId)!;
      lineItems.push({
        itemType: 'PACKAGE',
        sourceId: pkg._id,
        nameSnapshot: pkg.name,
        quantity: reqItem.quantity,
        unitDailyRatePaise: pkg.packageDailyRatePaise,
        lineRentalPaise: calcLineRentalPaise(
          reqItem.quantity,
          pkg.packageDailyRatePaise,
          rentalDays,
        ),
        installationChargePaise: pkg.installationChargePaise * reqItem.quantity,
        securityDepositPaise: pkg.securityDepositPaise * reqItem.quantity,
      });

      for (const comp of pkg.items) {
        const compIdStr = comp.equipmentId.toString();
        const eq = equipmentMap.get(compIdStr);
        if (!eq) {
          throw new BadRequestError(
            `Component inside package "${pkg.name}" is unavailable.`,
            'UNAVAILABLE_PACKAGE_COMPONENT',
          );
        }

        const neededQty = comp.quantity * reqItem.quantity;
        const effectiveSetup = Math.max(eq.setupBufferDays, pkg.setupBufferDays);
        const effectivePickup = Math.max(eq.pickupBufferDays, pkg.pickupBufferDays);

        const existing = aggregatedMap.get(compIdStr);
        if (existing) {
          existing.aggregatedQuantity += neededQty;
          existing.setupBufferDays = Math.max(existing.setupBufferDays, effectiveSetup);
          existing.pickupBufferDays = Math.max(existing.pickupBufferDays, effectivePickup);
        } else {
          aggregatedMap.set(compIdStr, {
            equipmentId: eq._id,
            name: eq.name,
            aggregatedQuantity: neededQty,
            setupBufferDays: effectiveSetup,
            pickupBufferDays: effectivePickup,
          });
        }
      }
    }
  }

  // Canonical lock order: ascending equipmentId string and ascending calendar dates
  const sortedEntries = Array.from(aggregatedMap.entries())
    .sort(([idA], [idB]) => idA.localeCompare(idB))
    .map(([, entry]) => {
      const range = expandBufferRange({
        eventStartDate,
        eventEndDate,
        setupBufferDays: entry.setupBufferDays,
        pickupBufferDays: entry.pickupBufferDays,
      });
      return {
        equipmentId: entry.equipmentId,
        name: entry.name,
        aggregatedQuantity: entry.aggregatedQuantity,
        setupBufferDays: entry.setupBufferDays,
        pickupBufferDays: entry.pickupBufferDays,
        allocationStartDate: range.allocationStartDate,
        allocationEndDate: range.allocationEndDate,
        allocationDates: range.allocationDates,
      };
    });

  return {
    rentalDays,
    lineItems,
    aggregatedRequirements: sortedEntries,
  };
}

/**
 * Releases any expired ACTIVE holds overlapping requested equipment inside the active transaction
 * so an un-swept expired hold never falsely blocks subsequent availability.
 */
async function releaseExpiredHoldsInSession(params: {
  vendorId: Types.ObjectId;
  equipmentIds: Types.ObjectId[];
  now: Date;
  session: ClientSession;
}): Promise<void> {
  const expiredHolds = await InventoryHoldModel.find({
    vendorId: params.vendorId,
    status: 'ACTIVE',
    inventoryState: 'HELD',
    expiresAt: { $lte: params.now },
    'allocatedItems.equipmentId': { $in: params.equipmentIds },
  })
    .select('_id')
    .sort({ _id: 1 })
    .session(params.session);

  for (const stub of expiredHolds) {
    const claimedHold = await InventoryHoldModel.findOneAndUpdate(
      {
        _id: stub._id,
        status: 'ACTIVE',
        inventoryState: 'HELD',
        expiresAt: { $lte: params.now },
      },
      {
        $set: {
          status: 'EXPIRED',
          inventoryState: 'RELEASED',
          releasedAt: params.now,
        },
      },
      { session: params.session, new: false },
    );

    if (!claimedHold) continue;

    await releaseAllocatedStockAtomic({
      items: claimedHold.allocatedItems.map((i) => ({
        equipmentId: i.equipmentId,
        aggregatedQuantity: i.aggregatedQuantity,
        allocationDates: i.allocationDates,
      })),
      releaseType: 'HELD',
      session: params.session,
    });

    await enqueueOutboxEvent({
      eventType: 'HOLD_EXPIRED',
      aggregateType: 'InventoryHold',
      aggregateId: claimedHold._id.toString(),
      payload: {
        holdId: claimedHold._id.toString(),
        customerId: claimedHold.customerId.toString(),
        vendorId: claimedHold.vendorId.toString(),
        lazyReclaimed: true,
      },
      session: params.session,
    });
  }
}

/**
 * Atomically allocates HELD or CONFIRMED stock across every (equipmentId, allocationDate)
 * inside one transaction, touching Equipment.stockGuardRevision to serialize with stock reductions.
 */
export async function allocateInventoryAtomic(params: {
  vendorId: Types.ObjectId;
  requirements: AggregatedEquipmentRequirement[];
  mode: 'HOLD' | 'CONFIRMED';
  now: Date;
  session: ClientSession;
}): Promise<void> {
  const { vendorId, requirements, mode, now, session } = params;

  await releaseExpiredHoldsInSession({
    vendorId,
    equipmentIds: requirements.map((r) => r.equipmentId),
    now,
    session,
  });

  for (const req of requirements) {
    // Increment stockGuardRevision inside transaction to serialize with vendor stock edits
    const eq = await EquipmentModel.findOneAndUpdate(
      {
        _id: req.equipmentId,
        vendorId,
        isDeleted: false,
        isAvailable: true,
        totalQuantity: { $gte: req.aggregatedQuantity },
      },
      { $inc: { stockGuardRevision: 1 } },
      { session, new: true },
    );

    if (!eq) {
      throw new ConflictError(
        `Insufficient total stock or unavailable equipment for "${req.name}" (requested ${req.aggregatedQuantity}).`,
        'INSUFFICIENT_INVENTORY',
        { equipmentId: req.equipmentId.toString(), requestedQuantity: req.aggregatedQuantity },
      );
    }

    for (const allocationDate of req.allocationDates) {
      await InventoryAllocationModel.updateOne(
        { equipmentId: req.equipmentId, allocationDate },
        { $setOnInsert: { vendorId, confirmedQuantity: 0, heldQuantity: 0 } },
        { upsert: true, session },
      );

      const updated = await InventoryAllocationModel.findOneAndUpdate(
        {
          equipmentId: req.equipmentId,
          allocationDate,
          $expr: {
            $lte: [
              { $add: ['$confirmedQuantity', '$heldQuantity', req.aggregatedQuantity] },
              eq.totalQuantity,
            ],
          },
        },
        {
          $inc:
            mode === 'HOLD'
              ? { heldQuantity: req.aggregatedQuantity }
              : { confirmedQuantity: req.aggregatedQuantity },
        },
        { session: params.session, new: true },
      );

      if (!updated) {
        const current = await InventoryAllocationModel.findOne({
          equipmentId: req.equipmentId,
          allocationDate,
        })
          .session(session)
          .lean();
        const reserved = (current?.confirmedQuantity ?? 0) + (current?.heldQuantity ?? 0);
        const remaining = Math.max(0, eq.totalQuantity - reserved);
        throw new ConflictError(
          `Only ${remaining} unit(s) of "${req.name}" remain available on ${allocationDate} (requested ${req.aggregatedQuantity}).`,
          'INSUFFICIENT_INVENTORY',
          {
            equipmentId: req.equipmentId.toString(),
            allocationDate,
            requestedQuantity: req.aggregatedQuantity,
            availableQuantity: remaining,
          },
        );
      }
    }
  }
}

/**
 * Atomically claims an active unexpired InventoryHold and shifts heldQuantity -> confirmedQuantity.
 */
export async function convertHoldToConfirmedAtomic(params: {
  holdId: string;
  customerId: Types.ObjectId;
  vendorId: Types.ObjectId;
  now: Date;
  session: ClientSession;
}) {
  const { holdId, customerId, vendorId, now, session } = params;

  const claimedHold = await InventoryHoldModel.findOneAndUpdate(
    {
      _id: holdId,
      customerId,
      vendorId,
      status: 'ACTIVE',
      inventoryState: 'HELD',
      expiresAt: { $gt: now },
    },
    {
      $set: {
        status: 'CONVERTED',
        inventoryState: 'TRANSFERRED_TO_BOOKING',
      },
    },
    { session, new: true },
  );

  if (!claimedHold) {
    const existing = await InventoryHoldModel.findById(holdId).session(session).lean();
    if (!existing) {
      throw new NotFoundError('Inventory hold not found', 'HOLD_NOT_FOUND');
    }
    if (existing.customerId.toString() !== customerId.toString()) {
      throw new NotFoundError('Inventory hold not found for your account', 'HOLD_NOT_FOUND');
    }
    if (existing.vendorId.toString() !== vendorId.toString()) {
      throw new BadRequestError(
        'Inventory hold belongs to a different vendor',
        'HOLD_VENDOR_MISMATCH',
      );
    }
    if (existing.status === 'ACTIVE' && existing.expiresAt <= now) {
      throw new ConflictError(
        'Your 15-minute inventory hold has expired. Please re-check availability.',
        'HOLD_EXPIRED',
      );
    }
    throw new ConflictError(
      `Inventory hold is no longer active (current status: ${existing.status}).`,
      'HOLD_NOT_ACTIVE',
    );
  }

  const sortedItems = [...claimedHold.allocatedItems].sort((a, b) =>
    a.equipmentId.toString().localeCompare(b.equipmentId.toString()),
  );

  for (const item of sortedItems) {
    const eq = await EquipmentModel.findOneAndUpdate(
      {
        _id: item.equipmentId,
        vendorId,
        isDeleted: false,
        isAvailable: true,
        totalQuantity: { $gte: item.aggregatedQuantity },
      },
      { $inc: { stockGuardRevision: 1 } },
      { session, new: true },
    );

    if (!eq) {
      throw new ConflictError(
        'One or more held equipment items became unavailable or stock was reduced before checkout.',
        'INSUFFICIENT_INVENTORY',
      );
    }

    for (const allocationDate of [...item.allocationDates].sort()) {
      const shifted = await InventoryAllocationModel.findOneAndUpdate(
        {
          equipmentId: item.equipmentId,
          allocationDate,
          heldQuantity: { $gte: item.aggregatedQuantity },
          $expr: {
            $lte: [{ $add: ['$confirmedQuantity', '$heldQuantity'] }, eq.totalQuantity],
          },
        },
        {
          $inc: {
            heldQuantity: -item.aggregatedQuantity,
            confirmedQuantity: item.aggregatedQuantity,
          },
        },
        { session: params.session, new: true },
      );

      if (!shifted) {
        throw new ConflictError(
          `Hold inventory invariant failed while converting ${allocationDate}. Please retry checkout.`,
          'HOLD_CONVERSION_CONFLICT',
        );
      }
    }
  }

  return claimedHold;
}

/**
 * Underflow-safe atomic release of HELD or CONFIRMED stock using immutable snapshot items.
 */
export async function releaseAllocatedStockAtomic(params: {
  items: Array<{
    equipmentId: Types.ObjectId;
    aggregatedQuantity: number;
    allocationDates: string[];
  }>;
  releaseType: 'HELD' | 'CONFIRMED';
  session: ClientSession;
}): Promise<void> {
  const sortedItems = [...params.items].sort((a, b) =>
    a.equipmentId.toString().localeCompare(b.equipmentId.toString()),
  );

  for (const item of sortedItems) {
    for (const allocationDate of [...item.allocationDates].sort()) {
      const floorFilter =
        params.releaseType === 'HELD'
          ? { heldQuantity: { $gte: item.aggregatedQuantity } }
          : { confirmedQuantity: { $gte: item.aggregatedQuantity } };

      const decUpdate =
        params.releaseType === 'HELD'
          ? { $inc: { heldQuantity: -item.aggregatedQuantity } }
          : { $inc: { confirmedQuantity: -item.aggregatedQuantity } };

      const released = await InventoryAllocationModel.findOneAndUpdate(
        {
          equipmentId: item.equipmentId,
          allocationDate,
          ...floorFilter,
        },
        decUpdate,
        { session: params.session, new: true },
      );

      if (!released) {
        throw new ConflictError(
          `Inventory release underflow prevented on equipment ${item.equipmentId.toString()} date ${allocationDate}.`,
          'INVENTORY_UNDERFLOW_PREVENTED',
        );
      }
    }
  }
}
