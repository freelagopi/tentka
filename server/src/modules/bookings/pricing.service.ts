import { BadRequestError } from '../../utils/AppError';
import {
  assertNonNegativeSafeInt,
  calcAdvanceSplitPaise,
  calcBpsPaise,
  calcDeliveryFeePaise,
  divideRoundHalfUpBigInt,
} from '../../utils/money';
import { PlatformConfigDoc } from '../platformConfig/platformConfig.model';
import { VendorDoc } from '../vendors/vendor.model';
import { BookingLineItemSnapshot, BookingPriceSnapshot } from './booking.model';

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Deterministic spherical straight-line distance in integer metres between [lng, lat] points.
 */
export function computeStraightLineDistanceMeters(
  originCoords: [number, number],
  destCoords: [number, number],
): number {
  const [lon1, lat1] = originCoords;
  const [lon2, lat2] = destCoords;
  const R = 6_371_000; // Earth mean radius in metres
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(0, Math.round(R * c));
}

/**
 * Computes delivery distance outside MongoDB transactions.
 * Enforces vendor serviceRadiusKm and applies deterministic detour multiplier when Google Maps API is not enabled.
 */
export function computeDeliveryDistanceForVendor(params: {
  vendorCoordinates: [number, number];
  venueCoordinates: [number, number];
  serviceRadiusKm: number;
  roadDetourMultiplierBps: number;
}): {
  straightLineMeters: number;
  deliveryDistanceMeters: number;
  distanceCalculationMethod: 'ROAD_DISTANCE' | 'STRAIGHT_LINE_ESTIMATE';
} {
  const straightLineMeters = computeStraightLineDistanceMeters(
    params.vendorCoordinates,
    params.venueCoordinates,
  );
  const maxRadiusMeters = params.serviceRadiusKm * 1000;

  if (straightLineMeters > maxRadiusMeters) {
    throw new BadRequestError(
      `Event venue is ${(straightLineMeters / 1000).toFixed(1)} km away, exceeding vendor delivery radius of ${params.serviceRadiusKm} km.`,
      'OUTSIDE_SERVICE_RADIUS',
      { straightLineMeters, maxRadiusMeters },
    );
  }

  const deliveryDistanceMeters = divideRoundHalfUpBigInt(
    BigInt(straightLineMeters) * BigInt(params.roadDetourMultiplierBps),
    10000n,
  );

  return {
    straightLineMeters,
    deliveryDistanceMeters,
    distanceCalculationMethod: 'STRAIGHT_LINE_ESTIMATE',
  };
}

export function computeAuthoritativeBookingPricing(params: {
  vendor: Pick<VendorDoc, 'pricingConfig'>;
  config: Pick<PlatformConfigDoc, 'defaultCommissionBps' | 'defaultAdvancePercent' | 'gstRateBps'>;
  lineItems: BookingLineItemSnapshot[];
  deliveryDistanceMeters: number;
  distanceCalculationMethod: 'ROAD_DISTANCE' | 'STRAIGHT_LINE_ESTIMATE';
  discountPaise?: number;
  paymentMode: 'ADVANCE' | 'FULL';
}): BookingPriceSnapshot {
  const {
    vendor,
    config,
    lineItems,
    deliveryDistanceMeters,
    distanceCalculationMethod,
    discountPaise = 0,
    paymentMode,
  } = params;

  assertNonNegativeSafeInt(discountPaise, 'discountPaise');
  assertNonNegativeSafeInt(deliveryDistanceMeters, 'deliveryDistanceMeters');

  let equipmentSubtotalPaise = 0;
  let installationFeePaise = 0;
  let securityDepositPaise = 0;

  for (const line of lineItems) {
    equipmentSubtotalPaise += line.lineRentalPaise;
    installationFeePaise += line.installationChargePaise;
    securityDepositPaise += line.securityDepositPaise;
  }

  const baseDeliveryFeePaise = vendor.pricingConfig?.baseDeliveryFeePaise ?? 0;
  const perKmDeliveryFeePaise = vendor.pricingConfig?.perKmDeliveryFeePaise ?? 0;
  const deliveryFeePaise = calcDeliveryFeePaise(
    baseDeliveryFeePaise,
    perKmDeliveryFeePaise,
    deliveryDistanceMeters,
  );

  const preDiscountSubtotal = equipmentSubtotalPaise + deliveryFeePaise + installationFeePaise;
  if (discountPaise > preDiscountSubtotal) {
    throw new BadRequestError(
      'Discount cannot exceed pre-discount rental, delivery, and installation total.',
      'INVALID_DISCOUNT_AMOUNT',
    );
  }

  const taxableAmountPaise = preDiscountSubtotal - discountPaise;
  const gstRateBps = config.gstRateBps;
  const gstRegistered = vendor.pricingConfig?.gstRegistered ?? true;
  const gstAmountPaise = gstRegistered ? calcBpsPaise(taxableAmountPaise, gstRateBps, 0, 2800) : 0;

  // Security deposits are refundable and strictly excluded from GST & platform commission base
  const grandTotalPaise = taxableAmountPaise + gstAmountPaise + securityDepositPaise;

  const advancePercent =
    vendor.pricingConfig?.advancePaymentPercent ?? config.defaultAdvancePercent;
  const { advancePayablePaise, balancePayablePaise } = calcAdvanceSplitPaise(
    grandTotalPaise,
    paymentMode,
    advancePercent,
  );

  const platformCommissionBps =
    vendor.pricingConfig?.commissionRateBps ?? config.defaultCommissionBps;
  const platformCommissionPaise = calcBpsPaise(taxableAmountPaise, platformCommissionBps, 0, 5000);
  const vendorNetEarningPaise = taxableAmountPaise + gstAmountPaise - platformCommissionPaise;

  return {
    currency: 'INR',
    equipmentSubtotalPaise,
    deliveryDistanceMeters,
    distanceCalculationMethod,
    deliveryFeePaise,
    installationFeePaise,
    discountPaise,
    taxableAmountPaise,
    gstRateBps,
    gstAmountPaise,
    gstProvisional: true,
    securityDepositPaise,
    grandTotalPaise,
    paymentMode,
    advancePercent,
    advancePayablePaise,
    balancePayablePaise,
    platformCommissionBps,
    platformCommissionPaise,
    vendorNetEarningPaise,
  };
}
