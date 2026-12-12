import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { runWithRetryTransaction } from '../../utils/transaction';
import { BookingModel } from '../bookings/booking.model';
import { releaseAllocatedStockAtomic } from '../inventory/inventoryEngine.service';
import { InventoryHoldModel } from '../inventory/inventoryHold.model';
import {
  acquireSweeperLease,
  enqueueOutboxEvent,
  runOutboxDispatchSweep,
} from '../outbox/outbox.service';
import { QuotationModel } from '../quotations/quotation.model';
import { SweeperLockModel } from './sweeperLock.model';

const DEFAULT_BATCH_SIZE = 25;
const SWEEP_LEASE_MS = 25_000;

async function verifyActiveLease(
  lockId: string,
  ownerInstanceId: string,
  checkAt: Date,
): Promise<boolean> {
  const lease = await SweeperLockModel.findOne({
    _id: lockId,
    ownerInstanceId,
    lockedUntil: { $gt: checkAt },
  }).lean();
  return Boolean(lease);
}

/**
 * Releases expired ACTIVE inventory holds transactionally using distributed SweeperLock fencing.
 * Safe across multiple backend replicas and crash recovery.
 */
export async function runHoldExpirySweep(options?: {
  now?: Date;
  instanceId?: string;
  batchSize?: number;
}): Promise<{ acquiredLease: boolean; expiredCount: number }> {
  const now = options?.now ?? new Date();
  const instanceId = options?.instanceId ?? `worker-${process.pid}`;
  const batchSize = options?.batchSize ?? DEFAULT_BATCH_SIZE;

  const acquired = await acquireSweeperLease('holdSweeper', instanceId, SWEEP_LEASE_MS, now);
  if (!acquired) {
    return { acquiredLease: false, expiredCount: 0 };
  }

  const candidates = await InventoryHoldModel.find({
    status: 'ACTIVE',
    inventoryState: 'HELD',
    expiresAt: { $lte: now },
  })
    .select('_id')
    .sort({ expiresAt: 1 })
    .limit(batchSize)
    .lean();

  let expiredCount = 0;

  for (const candidate of candidates) {
    // Fence check so stale lease owners cannot process after lease handoff
    const stillHoldsLease = await verifyActiveLease('holdSweeper', instanceId, new Date());
    if (!stillHoldsLease) {
      break;
    }

    const released = await runWithRetryTransaction(async (session) => {
      const claimed = await InventoryHoldModel.findOneAndUpdate(
        {
          _id: candidate._id,
          status: 'ACTIVE',
          inventoryState: 'HELD',
          expiresAt: { $lte: now },
        },
        {
          $set: {
            status: 'EXPIRED',
            inventoryState: 'RELEASED',
            releasedAt: now,
          },
        },
        { session, new: true },
      );

      if (!claimed) {
        return false;
      }

      await releaseAllocatedStockAtomic({
        items: claimed.allocatedItems,
        releaseType: 'HELD',
        session,
      });

      await enqueueOutboxEvent({
        eventType: 'HOLD_EXPIRED',
        aggregateType: 'InventoryHold',
        aggregateId: claimed._id.toString(),
        payload: {
          holdId: claimed._id.toString(),
          vendorId: claimed.vendorId.toString(),
          customerId: claimed.customerId.toString(),
        },
        session,
      });

      return true;
    });

    if (released) {
      expiredCount += 1;
    }
  }

  if (expiredCount > 0) {
    logger.info('Hold expiry sweep released expired holds', { expiredCount, instanceId });
  }

  return { acquiredLease: true, expiredCount };
}

/**
 * Releases abandoned PENDING_PAYMENT bookings, enforces AWAITING_VENDOR_APPROVAL SLA auto-rejection,
 * and marks past-due QUOTED quotations as EXPIRED.
 */
export async function runBookingExpirationSweep(options?: {
  now?: Date;
  instanceId?: string;
  batchSize?: number;
}): Promise<{
  acquiredLease: boolean;
  expiredBookingsCount: number;
  autoRejectedCount: number;
  expiredQuotationsCount: number;
}> {
  const now = options?.now ?? new Date();
  const instanceId = options?.instanceId ?? `worker-${process.pid}`;
  const batchSize = options?.batchSize ?? DEFAULT_BATCH_SIZE;

  const acquired = await acquireSweeperLease(
    'bookingExpirationSweeper',
    instanceId,
    SWEEP_LEASE_MS,
    now,
  );
  if (!acquired) {
    return {
      acquiredLease: false,
      expiredBookingsCount: 0,
      autoRejectedCount: 0,
      expiredQuotationsCount: 0,
    };
  }

  let expiredBookingsCount = 0;
  let autoRejectedCount = 0;
  let expiredQuotationsCount = 0;

  // 1. Abandoned PENDING_PAYMENT bookings -> EXPIRED + stock release
  const unpaidCandidates = await BookingModel.find({
    status: 'PENDING_PAYMENT',
    inventoryState: 'ALLOCATED',
    paymentDeadlineAt: { $lte: now },
  })
    .select('_id')
    .sort({ paymentDeadlineAt: 1 })
    .limit(batchSize)
    .lean();

  for (const candidate of unpaidCandidates) {
    if (!(await verifyActiveLease('bookingExpirationSweeper', instanceId, new Date()))) {
      break;
    }

    const handled = await runWithRetryTransaction(async (session) => {
      const claimed = await BookingModel.findOneAndUpdate(
        {
          _id: candidate._id,
          status: 'PENDING_PAYMENT',
          inventoryState: 'ALLOCATED',
          paymentDeadlineAt: { $lte: now },
        },
        {
          $set: {
            status: 'EXPIRED',
            inventoryState: 'RELEASED',
          },
          $push: {
            statusHistory: {
              status: 'EXPIRED',
              changedByUserId: null,
              changedByRole: 'SYSTEM_SWEEPER',
              reason: 'Payment window elapsed prior to checkout completion',
              timestamp: now,
            },
          },
        },
        { session, new: true },
      );

      if (!claimed) {
        return false;
      }

      await releaseAllocatedStockAtomic({
        items: claimed.allocatedEquipment,
        releaseType: 'CONFIRMED',
        session,
      });

      await enqueueOutboxEvent({
        eventType: 'BOOKING_EXPIRED',
        aggregateType: 'Booking',
        aggregateId: claimed._id.toString(),
        payload: {
          bookingId: claimed._id.toString(),
          bookingNumber: claimed.bookingNumber,
          vendorId: claimed.vendorId.toString(),
          customerId: claimed.customerId.toString(),
        },
        session,
      });

      return true;
    });

    if (handled) {
      expiredBookingsCount += 1;
    }
  }

  // 2. Vendor approval SLA elapsed -> AUTO_REJECTED + stock release + Phase 7 refund event
  const slaCandidates = await BookingModel.find({
    status: 'AWAITING_VENDOR_APPROVAL',
    inventoryState: 'ALLOCATED',
    vendorApprovalDeadlineAt: { $ne: null, $lte: now },
  })
    .select('_id')
    .sort({ vendorApprovalDeadlineAt: 1 })
    .limit(batchSize)
    .lean();

  for (const candidate of slaCandidates) {
    if (!(await verifyActiveLease('bookingExpirationSweeper', instanceId, new Date()))) {
      break;
    }

    const handled = await runWithRetryTransaction(async (session) => {
      const claimed = await BookingModel.findOneAndUpdate(
        {
          _id: candidate._id,
          status: 'AWAITING_VENDOR_APPROVAL',
          inventoryState: 'ALLOCATED',
          vendorApprovalDeadlineAt: { $ne: null, $lte: now },
        },
        {
          $set: {
            status: 'AUTO_REJECTED',
            inventoryState: 'RELEASED',
          },
          $push: {
            statusHistory: {
              status: 'AUTO_REJECTED',
              changedByUserId: null,
              changedByRole: 'SYSTEM_SWEEPER',
              reason: 'Vendor did not respond within configured approval SLA window',
              timestamp: now,
            },
          },
        },
        { session, new: true },
      );

      if (!claimed) {
        return false;
      }

      await releaseAllocatedStockAtomic({
        items: claimed.allocatedEquipment,
        releaseType: 'CONFIRMED',
        session,
      });

      await enqueueOutboxEvent({
        eventType: 'BOOKING_AUTO_REJECTED',
        aggregateType: 'Booking',
        aggregateId: claimed._id.toString(),
        payload: {
          bookingId: claimed._id.toString(),
          bookingNumber: claimed.bookingNumber,
          refundRequiredPaise: claimed.paidAmountPaise,
        },
        session,
      });

      return true;
    });

    if (handled) {
      autoRejectedCount += 1;
    }
  }

  // 3. Stale QUOTED quotations past validUntil -> EXPIRED
  const expiredQuoteRes = await QuotationModel.updateMany(
    {
      status: 'QUOTED',
      validUntil: { $ne: null, $lte: now },
    },
    {
      $set: { status: 'EXPIRED' },
      $push: {
        revisionHistory: {
          revisionNumber: 99,
          status: 'EXPIRED',
          actorUserId: null,
          actorRole: 'SYSTEM_SWEEPER',
          items: [],
          priceSnapshot: null,
          validUntil: null,
          note: 'Quotation validity period expired',
          createdAt: now,
        },
      },
    },
  );
  expiredQuotationsCount = expiredQuoteRes.modifiedCount ?? 0;

  if (expiredBookingsCount > 0 || autoRejectedCount > 0 || expiredQuotationsCount > 0) {
    logger.info('Booking expiration sweep finished', {
      expiredBookingsCount,
      autoRejectedCount,
      expiredQuotationsCount,
      instanceId,
    });
  }

  return {
    acquiredLease: true,
    expiredBookingsCount,
    autoRejectedCount,
    expiredQuotationsCount,
  };
}

let holdTimer: NodeJS.Timeout | null = null;
let bookingTimer: NodeJS.Timeout | null = null;
let outboxTimer: NodeJS.Timeout | null = null;

export function startBackgroundWorkers(): void {
  if (env.NODE_ENV === 'test') {
    return;
  }
  if (holdTimer || bookingTimer || outboxTimer) {
    return;
  }

  const instanceId = `tentkart-api-${process.pid}`;

  holdTimer = setInterval(() => {
    void runHoldExpirySweep({ instanceId }).catch((err: unknown) => {
      logger.error('Hold expiry sweeper tick error', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    });
  }, 30_000);
  holdTimer.unref();

  bookingTimer = setInterval(() => {
    void runBookingExpirationSweep({ instanceId }).catch((err: unknown) => {
      logger.error('Booking expiration sweeper tick error', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    });
  }, 60_000);
  bookingTimer.unref();

  outboxTimer = setInterval(() => {
    void runOutboxDispatchSweep({ instanceId }).catch((err: unknown) => {
      logger.error('Outbox dispatch worker tick error', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    });
  }, 5_000);
  outboxTimer.unref();

  logger.info('TentKart Phase 6 background sweepers started', {
    holdSweepMs: 30_000,
    bookingSweepMs: 60_000,
    outboxSweepMs: 5_000,
    instanceId,
  });
}

export function stopBackgroundWorkers(): void {
  if (holdTimer) {
    clearInterval(holdTimer);
    holdTimer = null;
  }
  if (bookingTimer) {
    clearInterval(bookingTimer);
    bookingTimer = null;
  }
  if (outboxTimer) {
    clearInterval(outboxTimer);
    outboxTimer = null;
  }
}
