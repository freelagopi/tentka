import { Types } from 'mongoose';
import { ForbiddenError, NotFoundError } from '../../utils/AppError';
import { expandBufferRange, validateBookingDateWindow } from '../../utils/tzDates';
import { EquipmentDoc, EquipmentModel } from '../equipment/equipment.model';
import { PlatformConfigModel } from '../platformConfig/platformConfig.model';
import { VendorModel } from '../vendors/vendor.model';
import { InventoryAllocationModel } from './inventoryAllocation.model';
import { InventoryHoldModel } from './inventoryHold.model';

export interface DailyAvailabilityBreakdown {
  date: string;
  confirmedQuantity: number;
  heldQuantity: number;
  availableQuantity: number;
}

export interface EquipmentAvailabilityReport {
  equipmentId: string;
  equipmentName: string;
  vendorId: string;
  vendorTimezone: string;
  totalQuantity: number;
  requestedQuantity: number;
  minOrderQuantity: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  rentalDays: number;
  effectiveWindow: {
    eventStartDate: string;
    eventEndDate: string;
    allocationStartDate: string;
    allocationEndDate: string;
    totalBlockedDays: number;
  };
  availableQuantity: number;
  isAvailable: boolean;
  canMeetMinOrder: boolean;
  dailyBreakdown: DailyAvailabilityBreakdown[];
  informational: true;
  disclaimer: string;
}

export interface BatchItemLike {
  _id: Types.ObjectId;
  totalQuantity: number;
  minOrderQuantity: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  isAvailable: boolean;
  isDeleted: boolean;
}

/**
 * Pure read-only availability calculator across a vendor-timezone date range + buffers.
 * Subtracts confirmed allocations and active non-expired holds (excluding uncollected expired holds).
 */
export async function computeBatchAvailability(params: {
  items: BatchItemLike[];
  vendorTimezone: string;
  startDate: string;
  endDate: string;
  now?: Date;
}): Promise<
  Map<
    string,
    {
      availableQuantity: number;
      allocationStartDate: string;
      allocationEndDate: string;
      dailyBreakdown: DailyAvailabilityBreakdown[];
    }
  >
> {
  const { items, startDate, endDate, now = new Date() } = params;
  const resultMap = new Map<
    string,
    {
      availableQuantity: number;
      allocationStartDate: string;
      allocationEndDate: string;
      dailyBreakdown: DailyAvailabilityBreakdown[];
    }
  >();

  if (items.length === 0) return resultMap;

  const equipmentIds = items.map((i) => i._id);
  const allDatesSet = new Set<string>();
  const itemWindows = new Map<
    string,
    { allocationStartDate: string; allocationEndDate: string; allocationDates: string[] }
  >();

  for (const item of items) {
    const win = expandBufferRange({
      eventStartDate: startDate,
      eventEndDate: endDate,
      setupBufferDays: item.setupBufferDays,
      pickupBufferDays: item.pickupBufferDays,
    });
    itemWindows.set(item._id.toString(), win);
    for (const d of win.allocationDates) {
      allDatesSet.add(d);
    }
  }

  const allDates = Array.from(allDatesSet);

  const [allocations, staleExpiredHolds] = await Promise.all([
    InventoryAllocationModel.find({
      equipmentId: { $in: equipmentIds },
      allocationDate: { $in: allDates },
    }).lean(),
    InventoryHoldModel.find({
      status: 'ACTIVE',
      expiresAt: { $lte: now },
      'allocatedItems.equipmentId': { $in: equipmentIds },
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

  // Track expired uncollected holds so informational reads remain accurate even before holdSweeper runs
  const staleHoldLookup = new Map<string, number>();
  for (const hold of staleExpiredHolds) {
    for (const ai of hold.allocatedItems) {
      const eqKey = ai.equipmentId.toString();
      for (const d of ai.allocationDates) {
        const k = `${eqKey}:${d}`;
        staleHoldLookup.set(k, (staleHoldLookup.get(k) ?? 0) + ai.aggregatedQuantity);
      }
    }
  }

  for (const item of items) {
    const eqId = item._id.toString();
    const win = itemWindows.get(eqId)!;
    const dailyBreakdown: DailyAvailabilityBreakdown[] = [];
    let minAvailable = item.isAvailable && !item.isDeleted ? item.totalQuantity : 0;

    for (const d of win.allocationDates) {
      const k = `${eqId}:${d}`;
      const rawAlloc = allocLookup.get(k) ?? { confirmed: 0, held: 0 };
      const staleQty = staleHoldLookup.get(k) ?? 0;
      const effectiveHeld = Math.max(0, rawAlloc.held - staleQty);
      const reserved = rawAlloc.confirmed + effectiveHeld;
      const remaining =
        item.isAvailable && !item.isDeleted ? Math.max(0, item.totalQuantity - reserved) : 0;

      if (remaining < minAvailable) {
        minAvailable = remaining;
      }

      dailyBreakdown.push({
        date: d,
        confirmedQuantity: rawAlloc.confirmed,
        heldQuantity: effectiveHeld,
        availableQuantity: remaining,
      });
    }

    resultMap.set(eqId, {
      availableQuantity: Math.max(0, minAvailable),
      allocationStartDate: win.allocationStartDate,
      allocationEndDate: win.allocationEndDate,
      dailyBreakdown,
    });
  }

  return resultMap;
}

export async function getPublicEquipmentAvailability(params: {
  equipmentId: string;
  startDate: string;
  endDate: string;
  quantity?: number;
  now?: Date;
}): Promise<EquipmentAvailabilityReport> {
  const { equipmentId, startDate, endDate, quantity = 1, now = new Date() } = params;

  const equipment = (await EquipmentModel.findOne({
    _id: equipmentId,
    isDeleted: false,
  }).lean()) as EquipmentDoc | null;

  if (!equipment) {
    throw new NotFoundError('Equipment not found', 'EQUIPMENT_NOT_FOUND');
  }

  const vendor = await VendorModel.findOne({
    _id: equipment.vendorId,
    approvalStatus: 'APPROVED',
    isActive: true,
  })
    .select('timezone')
    .lean();

  if (!vendor) {
    throw new NotFoundError(
      'Equipment is not currently available from an approved vendor',
      'EQUIPMENT_NOT_FOUND',
    );
  }

  const config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean();
  const vendorTimezone = vendor.timezone || 'Asia/Kolkata';

  const { rentalDays } = validateBookingDateWindow({
    eventStartDate: startDate,
    eventEndDate: endDate,
    vendorTimezone,
    maxBookingDurationDays: config?.maxBookingDurationDays ?? 30,
    maxAdvanceBookingDays: config?.maxAdvanceBookingDays ?? 365,
    now,
  });

  const batch = await computeBatchAvailability({
    items: [equipment],
    vendorTimezone,
    startDate,
    endDate,
    now,
  });

  const report = batch.get(equipment._id.toString())!;
  const isAvailable =
    equipment.isAvailable &&
    report.availableQuantity >= quantity &&
    report.availableQuantity >= equipment.minOrderQuantity;

  return {
    equipmentId: equipment._id.toString(),
    equipmentName: equipment.name,
    vendorId: equipment.vendorId.toString(),
    vendorTimezone,
    totalQuantity: equipment.totalQuantity,
    requestedQuantity: quantity,
    minOrderQuantity: equipment.minOrderQuantity,
    setupBufferDays: equipment.setupBufferDays,
    pickupBufferDays: equipment.pickupBufferDays,
    rentalDays,
    effectiveWindow: {
      eventStartDate: startDate,
      eventEndDate: endDate,
      allocationStartDate: report.allocationStartDate,
      allocationEndDate: report.allocationEndDate,
      totalBlockedDays: report.dailyBreakdown.length,
    },
    availableQuantity: report.availableQuantity,
    isAvailable,
    canMeetMinOrder: report.availableQuantity >= equipment.minOrderQuantity,
    dailyBreakdown: report.dailyBreakdown,
    informational: true,
    disclaimer:
      'Displayed availability is informational only and does not guarantee reservation until checkout hold confirmation.',
  };
}

/**
 * Vendor-scoped read-only availability check reusing computeBatchAvailability directly.
 * Allows inspecting draft, paused, or pending-approval SKUs belonging exclusively to vendorId.
 */
export async function getVendorScopedEquipmentAvailability(params: {
  vendorId: string;
  vendorTimezone: string;
  equipmentId: string;
  startDate: string;
  endDate: string;
  quantity?: number;
  now?: Date;
}): Promise<EquipmentAvailabilityReport> {
  const {
    vendorId,
    vendorTimezone,
    equipmentId,
    startDate,
    endDate,
    quantity = 1,
    now = new Date(),
  } = params;

  const equipment = (await EquipmentModel.findById(equipmentId).lean()) as EquipmentDoc | null;
  if (!equipment || equipment.isDeleted) {
    throw new NotFoundError('Equipment not found', 'EQUIPMENT_NOT_FOUND');
  }

  if (equipment.vendorId.toString() !== vendorId) {
    throw new ForbiddenError(
      'Cross-vendor equipment access denied',
      'VENDOR_TENANT_ISOLATION_VIOLATION',
    );
  }

  const config = await PlatformConfigModel.findOne({ configKey: 'GLOBAL' }).lean();
  const tz = vendorTimezone || 'Asia/Kolkata';

  const { rentalDays } = validateBookingDateWindow({
    eventStartDate: startDate,
    eventEndDate: endDate,
    vendorTimezone: tz,
    maxBookingDurationDays: config?.maxBookingDurationDays ?? 30,
    maxAdvanceBookingDays: config?.maxAdvanceBookingDays ?? 365,
    now,
  });

  const batch = await computeBatchAvailability({
    items: [equipment],
    vendorTimezone: tz,
    startDate,
    endDate,
    now,
  });

  const report = batch.get(equipment._id.toString())!;
  const isAvailable =
    equipment.isAvailable &&
    report.availableQuantity >= quantity &&
    report.availableQuantity >= equipment.minOrderQuantity;

  return {
    equipmentId: equipment._id.toString(),
    equipmentName: equipment.name,
    vendorId,
    vendorTimezone: tz,
    totalQuantity: equipment.totalQuantity,
    requestedQuantity: quantity,
    minOrderQuantity: equipment.minOrderQuantity,
    setupBufferDays: equipment.setupBufferDays,
    pickupBufferDays: equipment.pickupBufferDays,
    rentalDays,
    effectiveWindow: {
      eventStartDate: startDate,
      eventEndDate: endDate,
      allocationStartDate: report.allocationStartDate,
      allocationEndDate: report.allocationEndDate,
      totalBlockedDays: report.dailyBreakdown.length,
    },
    availableQuantity: report.availableQuantity,
    isAvailable,
    canMeetMinOrder: report.availableQuantity >= equipment.minOrderQuantity,
    dailyBreakdown: report.dailyBreakdown,
    informational: true,
    disclaimer: 'Vendor availability projection across setup and pickup buffer dates.',
  };
}
