import mongoose, { Document, Schema, Types } from 'mongoose';
import { BookingPriceSnapshot } from '../bookings/booking.model';

export type QuotationStatus =
  | 'REQUESTED'
  | 'QUOTED'
  | 'ACCEPTED'
  | 'DECLINED_BY_VENDOR'
  | 'REJECTED_BY_CUSTOMER'
  | 'EXPIRED'
  | 'CONVERTED';

export interface QuotationItemDoc {
  itemType: 'EQUIPMENT' | 'PACKAGE';
  sourceId: Types.ObjectId;
  nameSnapshot: string;
  quantity: number;
  unitDailyRatePaise: number;
  lineRentalPaise: number;
  installationChargePaise: number;
  securityDepositPaise: number;
}

export interface QuotationRevisionEntry {
  revisionNumber: number;
  status: QuotationStatus;
  actorUserId: Types.ObjectId;
  actorRole: string;
  items: QuotationItemDoc[];
  priceSnapshot: BookingPriceSnapshot | null;
  validUntil: Date | null;
  note: string;
  createdAt: Date;
}

export interface QuotationDoc extends Document {
  _id: Types.ObjectId;
  quotationNumber: string;
  customerId: Types.ObjectId;
  vendorId: Types.ObjectId;
  vendorTimezone: string;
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
    customerNotes: string;
  };
  items: QuotationItemDoc[];
  priceSnapshot: BookingPriceSnapshot | null;
  vendorResponseNotes: string;
  validUntil: Date | null;
  status: QuotationStatus;
  convertedBookingId: Types.ObjectId | null;
  revisionHistory: QuotationRevisionEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const quotationItemSchema = new Schema<QuotationItemDoc>(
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

const quotationRevisionSchema = new Schema<QuotationRevisionEntry>(
  {
    revisionNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: [
        'REQUESTED',
        'QUOTED',
        'ACCEPTED',
        'DECLINED_BY_VENDOR',
        'REJECTED_BY_CUSTOMER',
        'EXPIRED',
        'CONVERTED',
      ],
      required: true,
    },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, required: true },
    items: { type: [quotationItemSchema], default: [] },
    priceSnapshot: { type: Schema.Types.Mixed, default: null },
    validUntil: { type: Date, default: null },
    note: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const quotationSchema = new Schema<QuotationDoc>(
  {
    quotationNumber: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true },
    vendorTimezone: { type: String, required: true, default: 'Asia/Kolkata' },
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
      customerNotes: { type: String, default: '', maxlength: 1000 },
    },
    items: { type: [quotationItemSchema], required: true },
    priceSnapshot: { type: Schema.Types.Mixed, default: null },
    vendorResponseNotes: { type: String, default: '', maxlength: 1000 },
    validUntil: { type: Date, default: null },
    status: {
      type: String,
      enum: [
        'REQUESTED',
        'QUOTED',
        'ACCEPTED',
        'DECLINED_BY_VENDOR',
        'REJECTED_BY_CUSTOMER',
        'EXPIRED',
        'CONVERTED',
      ],
      default: 'REQUESTED',
    },
    convertedBookingId: { type: Schema.Types.ObjectId, ref: 'Booking', default: null },
    revisionHistory: { type: [quotationRevisionSchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'quotations',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

quotationSchema.index({ customerId: 1, createdAt: -1 });
quotationSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
quotationSchema.index({ status: 1, validUntil: 1 });

export const QuotationModel =
  (mongoose.models.Quotation as mongoose.Model<QuotationDoc> | undefined) ||
  mongoose.model<QuotationDoc>('Quotation', quotationSchema);
