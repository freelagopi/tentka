import mongoose, { Document, Schema, Types } from 'mongoose';

export interface PackageLineItem {
  equipmentId: Types.ObjectId;
  quantity: number;
}

export interface EventPackageDoc extends Document {
  _id: Types.ObjectId;
  vendorId: Types.ObjectId;
  name: string;
  description: string;
  eventType: string;
  guestCapacity: number;
  images: Array<{ publicId: string; url: string }>;
  items: PackageLineItem[];
  packageDailyRatePaise: number;
  installationChargePaise: number;
  securityDepositPaise: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  isFeatured: boolean;
  isActive: boolean;
  isDeleted: boolean;
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const eventPackageSchema = new Schema<EventPackageDoc>(
  {
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', maxlength: 1500 },
    eventType: { type: String, required: true, trim: true },
    guestCapacity: { type: Number, default: 100, min: 1 },
    images: {
      type: [
        {
          publicId: { type: String, required: true },
          url: { type: String, required: true },
        },
      ],
      default: [],
      _id: false,
    },
    items: {
      type: [
        {
          equipmentId: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
          quantity: { type: Number, required: true, min: 1 },
        },
      ],
      default: [],
      _id: false,
    },
    packageDailyRatePaise: { type: Number, required: true, min: 0 },
    installationChargePaise: { type: Number, default: 0, min: 0 },
    securityDepositPaise: { type: Number, default: 0, min: 0 },
    setupBufferDays: { type: Number, default: 1, min: 0, max: 14 },
    pickupBufferDays: { type: Number, default: 1, min: 0, max: 14 },
    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'event_packages',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

eventPackageSchema.index({ vendorId: 1, isActive: 1, isDeleted: 1 });
eventPackageSchema.index({ eventType: 1 });

export const EventPackageModel =
  (mongoose.models.EventPackage as mongoose.Model<EventPackageDoc> | undefined) ||
  mongoose.model<EventPackageDoc>('EventPackage', eventPackageSchema);
