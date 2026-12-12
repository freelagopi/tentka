import mongoose, { Document, Schema, Types } from 'mongoose';

export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'AWAITING_VENDOR_APPROVAL'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'DISPATCHED'
  | 'SETUP_COMPLETED'
  | 'EVENT_ACTIVE'
  | 'PICKUP_SCHEDULED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'AUTO_REJECTED'
  | 'EXPIRED';

export type BookingPaymentStatus =
  | 'UNPAID'
  | 'ADVANCE_PAID'
  | 'FULLY_PAID'
  | 'LATE_PAYMENT_REFUND_PENDING'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED';

export type BookingInventoryState = 'NONE' | 'ALLOCATED' | 'RELEASED';

export type DepositStatus =
  'NOT_APPLICABLE' | 'PENDING' | 'COLLECTED' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'FORFEITED';

export interface BookingLineItemSnapshot {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: Types.ObjectId;
  nameSnapshot: string;
  quantity: number;
  unitDailyRatePaise: number;
  lineRentalPaise: number;
  installationChargePaise: number;
  securityDepositPaise: number;
}

export interface BookingAllocatedEquipmentSnapshot {
  equipmentId: Types.ObjectId;
  aggregatedQuantity: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  allocationStartDate: string;
  allocationEndDate: string;
  allocationDates: string[];
}

export interface BookingPriceSnapshot {
  currency: 'INR';
  equipmentSubtotalPaise: number;
  deliveryDistanceMeters: number;
  distanceCalculationMethod: 'ROAD_DISTANCE' | 'STRAIGHT_LINE_ESTIMATE';
  deliveryFeePaise: number;
  installationFeePaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  gstRateBps: number;
  gstAmountPaise: number;
  gstProvisional: boolean;
  securityDepositPaise: number;
  grandTotalPaise: number;
  paymentMode: 'ADVANCE' | 'FULL';
  advancePercent: number;
  advancePayablePaise: number;
  balancePayablePaise: number;
  platformCommissionBps: number;
  platformCommissionPaise: number;
  vendorNetEarningPaise: number;
}

export interface BookingPolicySnapshot {
  cancellationRules: Array<{ hoursBeforeEvent: number; refundPercent: number }>;
  vendorApprovalSlaHours: number;
  taxTreatmentNote: string;
}

export interface BookingStatusHistoryEntry {
  status: BookingStatus;
  changedByUserId?: Types.ObjectId | null;
  changedByRole: string;
  reason: string;
  timestamp: Date;
}

export interface BookingDoc extends Document {
  _id: Types.ObjectId;
  bookingNumber: string;
  idempotencyKey: string;
  customerId: Types.ObjectId;
  vendorId: Types.ObjectId;
  vendorTimezone: string;
  quotationId: Types.ObjectId | null;
  holdId: Types.ObjectId | null;
  eventDetails: {
    eventType: string;
    eventStartDate: string;
    eventEndDate: string;
    rentalDays: number;
    venueAddress: string;
    venueLocation: {
      type: 'Point';
      coordinates: [number, number];
    };
    contactPhone: string;
    notes: string;
  };
  lineItems: BookingLineItemSnapshot[];
  allocatedEquipment: BookingAllocatedEquipmentSnapshot[];
  priceSnapshot: BookingPriceSnapshot;
  policySnapshot: BookingPolicySnapshot;
  depositAccounting: {
    collectedPaise: number;
    deductedPaise: number;
    refundedPaise: number;
    status: DepositStatus;
  };
  paidAmountPaise: number;
  refundedAmountPaise: number;
  paymentStatus: BookingPaymentStatus;
  status: BookingStatus;
  inventoryState: BookingInventoryState;
  paymentDeadlineAt: Date;
  vendorApprovalDeadlineAt: Date | null;
  statusHistory: BookingStatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const lineItemSchema = new Schema<BookingLineItemSnapshot>(
  {
    itemType: { type: String, enum: ['EQUIPMENT', 'PACKAGE'], required: true },
    sourceId: { type: Schema.Types.ObjectId, required: true },
    nameSnapshot: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitDailyRatePaise: { type: Number, required: true, min: 0 },
    lineRentalPaise: { type: Number, required: true, min: 0 },
    installationChargePaise: { type: Number, required: true, min: 0 },
    securityDepositPaise: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const allocatedEquipmentSchema = new Schema<BookingAllocatedEquipmentSnapshot>(
  {
    equipmentId: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    aggregatedQuantity: { type: Number, required: true, min: 1 },
    setupBufferDays: { type: Number, required: true, min: 0 },
    pickupBufferDays: { type: Number, required: true, min: 0 },
    allocationStartDate: { type: String, required: true },
    allocationEndDate: { type: String, required: true },
    allocationDates: { type: [String], required: true },
  },
  { _id: false },
);

const statusHistorySchema = new Schema<BookingStatusHistoryEntry>(
  {
    status: {
      type: String,
      enum: [
        'PENDING_PAYMENT',
        'AWAITING_VENDOR_APPROVAL',
        'CONFIRMED',
        'PREPARING',
        'DISPATCHED',
        'SETUP_COMPLETED',
        'EVENT_ACTIVE',
        'PICKUP_SCHEDULED',
        'COMPLETED',
        'CANCELLED',
        'REJECTED',
        'AUTO_REJECTED',
        'EXPIRED',
      ],
      required: true,
    },
    changedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    changedByRole: { type: String, required: true },
    reason: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const bookingSchema = new Schema<BookingDoc>(
  {
    bookingNumber: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true },
    vendorTimezone: { type: String, required: true, default: 'Asia/Kolkata' },
    quotationId: { type: Schema.Types.ObjectId, ref: 'Quotation', default: null },
    holdId: { type: Schema.Types.ObjectId, ref: 'InventoryHold', default: null },
    eventDetails: {
      eventType: { type: String, required: true, trim: true, maxlength: 80 },
      eventStartDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      eventEndDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      rentalDays: { type: Number, required: true, min: 1 },
      venueAddress: { type: String, required: true, trim: true, maxlength: 400 },
      venueLocation: {
        type: { type: String, enum: ['Point'], default: 'Point', required: true },
        coordinates: { type: [Number], required: true },
      },
      contactPhone: { type: String, required: true, trim: true },
      notes: { type: String, default: '', maxlength: 800 },
    },
    lineItems: { type: [lineItemSchema], required: true },
    allocatedEquipment: { type: [allocatedEquipmentSchema], required: true },
    priceSnapshot: {
      currency: { type: String, enum: ['INR'], default: 'INR', required: true },
      equipmentSubtotalPaise: { type: Number, required: true, min: 0 },
      deliveryDistanceMeters: { type: Number, required: true, min: 0 },
      distanceCalculationMethod: {
        type: String,
        enum: ['ROAD_DISTANCE', 'STRAIGHT_LINE_ESTIMATE'],
        required: true,
      },
      deliveryFeePaise: { type: Number, required: true, min: 0 },
      installationFeePaise: { type: Number, required: true, min: 0 },
      discountPaise: { type: Number, required: true, min: 0, default: 0 },
      taxableAmountPaise: { type: Number, required: true, min: 0 },
      gstRateBps: { type: Number, required: true, min: 0 },
      gstAmountPaise: { type: Number, required: true, min: 0 },
      gstProvisional: { type: Boolean, default: true },
      securityDepositPaise: { type: Number, required: true, min: 0 },
      grandTotalPaise: { type: Number, required: true, min: 0 },
      paymentMode: { type: String, enum: ['ADVANCE', 'FULL'], required: true },
      advancePercent: { type: Number, required: true, min: 10, max: 100 },
      advancePayablePaise: { type: Number, required: true, min: 0 },
      balancePayablePaise: { type: Number, required: true, min: 0 },
      platformCommissionBps: { type: Number, required: true, min: 0, max: 5000 },
      platformCommissionPaise: { type: Number, required: true, min: 0 },
      vendorNetEarningPaise: { type: Number, required: true, min: 0 },
    },
    policySnapshot: {
      cancellationRules: [
        {
          hoursBeforeEvent: { type: Number, required: true },
          refundPercent: { type: Number, required: true },
          _id: false,
        },
      ],
      vendorApprovalSlaHours: { type: Number, required: true },
      taxTreatmentNote: { type: String, required: true },
    },
    depositAccounting: {
      collectedPaise: { type: Number, default: 0, min: 0 },
      deductedPaise: { type: Number, default: 0, min: 0 },
      refundedPaise: { type: Number, default: 0, min: 0 },
      status: {
        type: String,
        enum: [
          'NOT_APPLICABLE',
          'PENDING',
          'COLLECTED',
          'PARTIALLY_REFUNDED',
          'REFUNDED',
          'FORFEITED',
        ],
        default: 'PENDING',
      },
    },
    paidAmountPaise: { type: Number, default: 0, min: 0 },
    refundedAmountPaise: { type: Number, default: 0, min: 0 },
    paymentStatus: {
      type: String,
      enum: [
        'UNPAID',
        'ADVANCE_PAID',
        'FULLY_PAID',
        'LATE_PAYMENT_REFUND_PENDING',
        'PARTIALLY_REFUNDED',
        'REFUNDED',
      ],
      default: 'UNPAID',
    },
    status: {
      type: String,
      enum: [
        'PENDING_PAYMENT',
        'AWAITING_VENDOR_APPROVAL',
        'CONFIRMED',
        'PREPARING',
        'DISPATCHED',
        'SETUP_COMPLETED',
        'EVENT_ACTIVE',
        'PICKUP_SCHEDULED',
        'COMPLETED',
        'CANCELLED',
        'REJECTED',
        'AUTO_REJECTED',
        'EXPIRED',
      ],
      default: 'PENDING_PAYMENT',
    },
    inventoryState: {
      type: String,
      enum: ['NONE', 'ALLOCATED', 'RELEASED'],
      default: 'ALLOCATED',
    },
    paymentDeadlineAt: { type: Date, required: true },
    vendorApprovalDeadlineAt: { type: Date, default: null },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'bookings',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

bookingSchema.index({ customerId: 1, idempotencyKey: 1 }, { unique: true });
bookingSchema.index({ customerId: 1, createdAt: -1 });
bookingSchema.index({ vendorId: 1, status: 1, 'eventDetails.eventStartDate': 1 });
bookingSchema.index({ status: 1, paymentDeadlineAt: 1 });
bookingSchema.index({ status: 1, vendorApprovalDeadlineAt: 1 });

export const BookingModel =
  (mongoose.models.Booking as mongoose.Model<BookingDoc> | undefined) ||
  mongoose.model<BookingDoc>('Booking', bookingSchema);
