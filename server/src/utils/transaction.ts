import mongoose, { ClientSession } from 'mongoose';
import { logger } from '../config/logger';
import { ConflictError } from './AppError';

export const DEFAULT_MAX_TXN_RETRIES = 10;
export const DEFAULT_MAX_COMMIT_RETRIES = 5;

export interface TransactionSessionLike {
  startTransaction: (options?: Record<string, unknown>) => void;
  commitTransaction: () => Promise<void>;
  abortTransaction: () => Promise<void>;
  endSession: () => Promise<void>;
  inTransaction: () => boolean;
}

export interface TransactionRetryOptions {
  maxTxnRetries?: number;
  maxCommitRetries?: number;
  baseDelayMs?: number;
  retryOnDuplicateKey?: boolean;
  startSession?: () => Promise<TransactionSessionLike>;
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffWithJitter(attempt: number, baseDelayMs: number): number {
  const exp = Math.min(400, baseDelayMs * Math.pow(2, attempt));
  return Math.floor(Math.random() * exp);
}

export function hasMongoErrorLabel(error: unknown, label: string): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as {
    errorLabels?: string[];
    hasErrorLabel?: (lbl: string) => boolean;
  };
  if (typeof errObj.hasErrorLabel === 'function') {
    return errObj.hasErrorLabel(label);
  }
  return Array.isArray(errObj.errorLabels) && errObj.errorLabels.includes(label);
}

export function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: number }).code;
  return code === 11000;
}

async function safeAbort(session: TransactionSessionLike): Promise<void> {
  try {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
  } catch (abortErr) {
    logger.warn('Failed to abort MongoDB transaction cleanly', { abortErr });
  }
}

/**
 * Executes a callback inside a MongoDB ACID transaction with strict separation of concerns:
 * 1. TransientTransactionError (or allocation upsert E11000 when enabled) retries the full callback.
 * 2. UnknownTransactionCommitResult ONLY retries commitTransaction() itself in a bounded loop
 *    rather than blindly re-executing the transaction body.
 */
export async function runWithRetryTransaction<T>(
  operation: (session: ClientSession) => Promise<T>,
  options: TransactionRetryOptions = {},
): Promise<T> {
  const maxTxnRetries = options.maxTxnRetries ?? DEFAULT_MAX_TXN_RETRIES;
  const maxCommitRetries = options.maxCommitRetries ?? DEFAULT_MAX_COMMIT_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? 20;
  const retryOnDuplicateKey = options.retryOnDuplicateKey ?? true;
  const sleep = options.sleep ?? defaultSleep;
  const startSession =
    options.startSession ??
    (async () => (await mongoose.startSession()) as unknown as TransactionSessionLike);

  const session = await startSession();

  try {
    for (let txnAttempt = 0; txnAttempt < maxTxnRetries; txnAttempt += 1) {
      session.startTransaction({
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
      });

      let result: T;
      try {
        result = await operation(session as unknown as ClientSession);
      } catch (opErr) {
        await safeAbort(session);

        const canRetryOp =
          hasMongoErrorLabel(opErr, 'TransientTransactionError') ||
          opErr instanceof mongoose.Error.VersionError ||
          (retryOnDuplicateKey && isDuplicateKeyError(opErr));

        if (canRetryOp && txnAttempt + 1 < maxTxnRetries) {
          await sleep(backoffWithJitter(txnAttempt, baseDelayMs));
          continue;
        }
        if (canRetryOp) {
          throw new ConflictError(
            'High inventory concurrency contention detected. Please retry your request.',
            'CONCURRENCY_CONFLICT',
          );
        }
        throw opErr;
      }

      // Bounded commit retry loop specifically for UnknownTransactionCommitResult
      for (let commitAttempt = 0; commitAttempt < maxCommitRetries; commitAttempt += 1) {
        try {
          await session.commitTransaction();
          return result;
        } catch (commitErr) {
          if (
            hasMongoErrorLabel(commitErr, 'UnknownTransactionCommitResult') &&
            commitAttempt + 1 < maxCommitRetries
          ) {
            logger.warn('Retrying commitTransaction after UnknownTransactionCommitResult', {
              commitAttempt: commitAttempt + 1,
            });
            await sleep(backoffWithJitter(commitAttempt, baseDelayMs));
            continue;
          }

          if (
            hasMongoErrorLabel(commitErr, 'TransientTransactionError') &&
            txnAttempt + 1 < maxTxnRetries
          ) {
            await safeAbort(session);
            await sleep(backoffWithJitter(txnAttempt, baseDelayMs));
            break;
          }

          await safeAbort(session);
          throw commitErr;
        }
      }
    }

    throw new Error(`MongoDB transaction failed after ${maxTxnRetries} bounded retry attempts`);
  } finally {
    await session.endSession();
  }
}
