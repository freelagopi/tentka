import mongoose, { Document, Schema } from 'mongoose';
import { env } from '../../config/env';

export interface CancellationRule {
  hoursBeforeEvent: number;
  refundPercent: number;
}

export interface PlatformConfigDoc extends Document {
  configKey: string;
  defaultCommissionBps: number;
  defaultAdvancePercent: number;
  gstRateBps: number;
  holdDurationMinutes: number;
  pendingPaymentDeadlineMinutes: number;
  defaultVendorApprovalSlaHours: number;
  maxBookingDurationDays: number;
  maxAdvanceBookingDays: number;
  roadDetourMultiplierBps: number;
  cancellationRules: CancellationRule[];
  taxAssumptionsNote: string;
  updatedByAdminId?: mongoose.Types.ObjectId | null;
  updatedAt: Date;
}

const cancellationRuleSchema = new Schema<CancellationRule>(
  {
    hoursBeforeEvent: { type: Number, required: true, min: 0 },
    refundPercent: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false },
);

const platformConfigSchema = new Schema<PlatformConfigDoc>(
  {
    configKey: { type: String, required: true, unique: true, default: 'GLOBAL' },
    defaultCommissionBps: {
      type: Number,
      required: true,
      min: 0,
      max: 5000,
      default: env.DEFAULT_COMMISSION_BPS,
    },
    defaultAdvancePercent: {
      type: Number,
      required: true,
      min: 10,
      max: 100,
      default: env.DEFAULT_ADVANCE_PERCENT,
    },
    gstRateBps: {
      type: Number,
      required: true,
      min: 0,
      max: 2800,
      default: env.DEFAULT_GST_RATE_BPS,
    },
    holdDurationMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 60,
      default: env.HOLD_DURATION_MINUTES,
    },
    pendingPaymentDeadlineMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 60,
      default: env.PENDING_PAYMENT_DEADLINE_MINUTES,
    },
    defaultVendorApprovalSlaHours: {
      type: Number,
      required: true,
      min: 1,
      max: 72,
      default: env.DEFAULT_VENDOR_APPROVAL_SLA_HOURS,
    },
    maxBookingDurationDays: {
      type: Number,
      required: true,
      min: 1,
      max: 90,
      default: env.MAX_BOOKING_DURATION_DAYS,
    },
    maxAdvanceBookingDays: {
      type: Number,
      required: true,
      min: 7,
      max: 730,
      default: env.MAX_ADVANCE_BOOKING_DAYS,
    },
    roadDetourMultiplierBps: {
      type: Number,
      required: true,
      min: 10000,
      max: 20000,
      default: env.ROAD_DETOUR_MULTIPLIER_BPS,
    },
    cancellationRules: {
      type: [cancellationRuleSchema],
      default: [
        { hoursBeforeEvent: 168, refundPercent: 90 },
        { hoursBeforeEvent: 72, refundPercent: 50 },
        { hoursBeforeEvent: 0, refundPercent: 0 },
      ],
    },
    taxAssumptionsNote: {
      type: String,
      default:
        'Unresolved Business Assumption: GST treatment on equipment rentals, cancellation charges, and platform fees awaits final CA/tax sign-off prior to Phase 7 financial activation.',
    },
    updatedByAdminId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'platform_configs' },
);

export const PlatformConfigModel =
  (mongoose.models.PlatformConfig as mongoose.Model<PlatformConfigDoc> | undefined) ||
  mongoose.model<PlatformConfigDoc>('PlatformConfig', platformConfigSchema);
