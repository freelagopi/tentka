import { BadRequestError } from './AppError';

/**
 * Validates that a numeric value is a finite safe integer >= 0 (paise or metres).
 */
export function assertNonNegativeSafeInt(value: number, fieldName: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new BadRequestError(`${fieldName} must be a non-negative safe integer`);
  }
  return value;
}

/**
 * Deterministic half-up BigInt division converting back to validated safe integer paise.
 */
export function divideRoundHalfUpBigInt(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) {
    throw new BadRequestError('Denominator must be positive');
  }
  if (numerator < 0n) {
    throw new BadRequestError('Monetary numerator cannot be negative');
  }
  const rounded = (numerator + denominator / 2n) / denominator;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new BadRequestError('Calculated monetary amount exceeds safe integer limits');
  }
  return Number(rounded);
}

export function calcLineRentalPaise(
  quantity: number,
  unitDailyRatePaise: number,
  rentalDays: number,
): number {
  assertNonNegativeSafeInt(quantity, 'quantity');
  assertNonNegativeSafeInt(unitDailyRatePaise, 'unitDailyRatePaise');
  assertNonNegativeSafeInt(rentalDays, 'rentalDays');
  const total = BigInt(quantity) * BigInt(unitDailyRatePaise) * BigInt(rentalDays);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new BadRequestError('Rental line subtotal exceeds safe integer limits');
  }
  return Number(total);
}

export function calcDeliveryFeePaise(
  baseDeliveryFeePaise: number,
  perKmDeliveryFeePaise: number,
  deliveryDistanceMeters: number,
): number {
  assertNonNegativeSafeInt(baseDeliveryFeePaise, 'baseDeliveryFeePaise');
  assertNonNegativeSafeInt(perKmDeliveryFeePaise, 'perKmDeliveryFeePaise');
  assertNonNegativeSafeInt(deliveryDistanceMeters, 'deliveryDistanceMeters');

  const variableFee = divideRoundHalfUpBigInt(
    BigInt(deliveryDistanceMeters) * BigInt(perKmDeliveryFeePaise),
    1000n,
  );
  return baseDeliveryFeePaise + variableFee;
}

export function calcBpsPaise(amountPaise: number, bps: number, minBps = 0, maxBps = 10000): number {
  assertNonNegativeSafeInt(amountPaise, 'amountPaise');
  if (!Number.isSafeInteger(bps) || bps < minBps || bps > maxBps) {
    throw new BadRequestError(`Basis points (${bps}) out of allowed range [${minBps}, ${maxBps}]`);
  }
  return divideRoundHalfUpBigInt(BigInt(amountPaise) * BigInt(bps), 10000n);
}

export function calcAdvanceSplitPaise(
  grandTotalPaise: number,
  paymentMode: 'ADVANCE' | 'FULL',
  advancePercent: number,
): { advancePayablePaise: number; balancePayablePaise: number } {
  assertNonNegativeSafeInt(grandTotalPaise, 'grandTotalPaise');
  if (!Number.isSafeInteger(advancePercent) || advancePercent < 10 || advancePercent > 100) {
    throw new BadRequestError('advancePercent must be an integer between 10 and 100');
  }
  if (paymentMode === 'FULL') {
    return { advancePayablePaise: grandTotalPaise, balancePayablePaise: 0 };
  }
  const advancePayablePaise = divideRoundHalfUpBigInt(
    BigInt(grandTotalPaise) * BigInt(advancePercent),
    100n,
  );
  return {
    advancePayablePaise,
    balancePayablePaise: grandTotalPaise - advancePayablePaise,
  };
}

export function formatPaiseToINR(paise: number): string {
  const safePaise = Number.isFinite(paise) ? Math.trunc(paise) : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safePaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safePaise / 100);
}
