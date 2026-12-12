import { ClientSession } from 'mongoose';
import { logger } from '../../config/logger';
import { SweeperLockModel } from '../jobs/sweeperLock.model';
import { OutboxEventModel } from './outboxEvent.model';

export interface EnqueueOutboxParams {
  eventType: string;
  aggregateType: 'Booking' | 'InventoryHold' | 'Quotation' | 'Refund';
  aggregateId: string;
  payload: Record<string, unknown>;
  session: ClientSession;
}

export async function enqueueOutboxEvent(params: EnqueueOutboxParams): Promise<void> {
  await OutboxEventModel.create(
    [
      {
        eventType: params.eventType,
        aggregateType: params.aggregateType,
        aggregateId: params.aggregateId,
        payload: params.payload,
        status: 'PENDING',
        attempts: 0,
        maxAttempts: 5,
        nextAttemptAt: new Date(),
        lockedUntil: null,
      },
    ],
    { session: params.session },
  );
}

export async function acquireSweeperLease(
  lockId: string,
  ownerInstanceId: string,
  leaseMs: number,
  now: Date = new Date(),
): Promise<boolean> {
  const leaseUntil = new Date(now.getTime() + leaseMs);
  try {
    const acquired = await SweeperLockModel.findOneAndUpdate(
      {
        _id: lockId,
        $or: [{ lockedUntil: { $lte: now } }, { ownerInstanceId }],
      },
      {
        $set: {
          ownerInstanceId,
          lockedUntil: leaseUntil,
        },
      },
      { upsert: true, new: true },
    );
    return Boolean(acquired && acquired.ownerInstanceId === ownerInstanceId);
  } catch (err: unknown) {
    // E11000 duplicate key on simultaneous first-time upsert means another instance won the lease
    if (err && typeof err === 'object' && (err as { code?: number }).code === 11000) {
      return false;
    }
    throw err;
  }
}

export async function runOutboxDispatchSweep(options?: {
  now?: Date;
  instanceId?: string;
  batchSize?: number;
}): Promise<{ acquiredLease: boolean; processed: number; failed: number }> {
  const now = options?.now ?? new Date();
  const instanceId = options?.instanceId ?? `worker-${process.pid}`;
  const batchSize = options?.batchSize ?? 25;

  const acquired = await acquireSweeperLease('outboxWorker', instanceId, 15_000, now);
  if (!acquired) {
    return { acquiredLease: false, processed: 0, failed: 0 };
  }

  let processed = 0;
  let failed = 0;
  const lockExpiry = new Date(now.getTime() + 20_000);

  for (let i = 0; i < batchSize; i += 1) {
    // Verify this instance still holds a valid lease before claiming next item
    const activeLease = await SweeperLockModel.findOne({
      _id: 'outboxWorker',
      ownerInstanceId: instanceId,
      lockedUntil: { $gt: new Date() },
    }).lean();
    if (!activeLease) {
      break;
    }

    const claimed = await OutboxEventModel.findOneAndUpdate(
      {
        status: { $in: ['PENDING', 'PROCESSING'] },
        nextAttemptAt: { $lte: now },
        $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
      },
      {
        $set: {
          status: 'PROCESSING',
          lockedUntil: lockExpiry,
        },
      },
      { sort: { nextAttemptAt: 1, createdAt: 1 }, new: true },
    );

    if (!claimed) {
      break;
    }

    try {
      // Phase 6 persists domain events & logs dispatch cleanly (external email/SMS/Razorpay dispatch activates in Phases 7-8)
      logger.info('Outbox event dispatched cleanly (Phase 6 notification log)', {
        eventId: claimed._id.toString(),
        eventType: claimed.eventType,
        aggregateType: claimed.aggregateType,
        aggregateId: claimed.aggregateId,
      });

      await OutboxEventModel.updateOne(
        { _id: claimed._id, status: 'PROCESSING', lockedUntil: lockExpiry },
        {
          $set: {
            status: 'COMPLETED',
            lockedUntil: null,
            lastError: null,
          },
          $inc: { attempts: 1 },
        },
      );
      processed += 1;
    } catch (err) {
      failed += 1;
      const nextAttempts = claimed.attempts + 1;
      const deadLetter = nextAttempts >= claimed.maxAttempts;
      const backoffMs = Math.min(60_000, 1000 * Math.pow(2, nextAttempts));
      await OutboxEventModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: deadLetter ? 'DEAD_LETTER' : 'PENDING',
            attempts: nextAttempts,
            nextAttemptAt: new Date(now.getTime() + backoffMs),
            lockedUntil: null,
            lastError: err instanceof Error ? err.message : 'Outbox dispatch error',
          },
        },
      );
    }
  }

  return { acquiredLease: true, processed, failed };
}
