import mongoose, { Document, Schema, Types } from 'mongoose';

export interface EquipmentImage {
  publicId: string;
  url: string;
  isPrimary: boolean;
}

export interface EquipmentSpec {
  key: string;
  value: string;
}

export interface EquipmentDoc extends Document {
  _id: Types.ObjectId;
  vendorId: Types.ObjectId;
  categoryId: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  specifications: EquipmentSpec[];
  images: EquipmentImage[];
  totalQuantity: number;
  stockGuardRevision: number;
  dailyRatePaise: number;
  securityDepositPaise: number;
  installationChargePaise: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  minOrderQuantity: number;
  unitLabel: string;
  isFeatured: boolean;
  isAvailable: boolean;
  isDeleted: boolean;
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const equipmentSchema = new Schema<EquipmentDoc>(
  {
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: '', maxlength: 2000 },
    specifications: {
      type: [
        {
          key: { type: String, required: true },
          value: { type: String, required: true },
        },
      ],
      default: [],
      _id: false,
    },
    images: {
      type: [
        {
          publicId: { type: String, required: true },
          url: { type: String, required: true },
          isPrimary: { type: Boolean, default: false },
        },
      ],
      default: [],
      _id: false,
    },
    totalQuantity: { type: Number, required: true, min: 0 },
    stockGuardRevision: { type: Number, default: 0, min: 0 },
    dailyRatePaise: { type: Number, required: true, min: 0 },
    securityDepositPaise: { type: Number, default: 0, min: 0 },
    installationChargePaise: { type: Number, default: 0, min: 0 },
    setupBufferDays: { type: Number, default: 1, min: 0, max: 14 },
    pickupBufferDays: { type: Number, default: 1, min: 0, max: 14 },
    minOrderQuantity: { type: Number, default: 1, min: 1 },
    unitLabel: { type: String, default: 'Piece', trim: true },
    isFeatured: { type: Boolean, default: false },
    isAvailable: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'equipment',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

equipmentSchema.index({ vendorId: 1, isDeleted: 1, isAvailable: 1 });
equipmentSchema.index({ categoryId: 1, isAvailable: 1, isDeleted: 1 });
equipmentSchema.index({ vendorId: 1, slug: 1 }, { unique: true });
equipmentSchema.index({ name: 'text', description: 'text' });

export const EquipmentModel =
  (mongoose.models.Equipment as mongoose.Model<EquipmentDoc> | undefined) ||
  mongoose.model<EquipmentDoc>('Equipment', equipmentSchema);
