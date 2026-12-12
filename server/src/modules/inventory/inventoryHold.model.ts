import mongoose, { Document, Schema, Types } from 'mongoose';

export interface HoldAllocatedItem {
  equipmentId: Types.ObjectId;
  aggregatedQuantity: number;
  setupBufferDays: number;
  pickupBufferDays: number;
  allocationStartDate: string;
  allocationEndDate: string;
  allocationDates: string[];
}

export interface InventoryHoldDoc extends Document {
  _id: Types.ObjectId;
  customerId: Types.ObjectId;
  vendorId: Types.ObjectId;
  vendorTimezone: string;
  eventStartDate: string;
  eventEndDate: string;
  allocatedItems: HoldAllocatedItem[];
  status: 'ACTIVE' | 'CONVERTED' | 'RELEASED' | 'EXPIRED';
  inventoryState: 'HELD' | 'TRANSFERRED_TO_BOOKING' | 'RELEASED';
  expiresAt: Date;
  releasedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const holdAllocatedItemSchema = new Schema<HoldAllocatedItem>(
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

// Note: Intentionally NO MongoDB TTL index on expiresAt so inventory releases run via transactions.
const inventoryHoldSchema = new Schema<InventoryHoldDoc>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true },
    vendorTimezone: { type: String, required: true, default: 'Asia/Kolkata' },
    eventStartDate: { type: String, required: true },
    eventEndDate: { type: String, required: true },
    allocatedItems: { type: [holdAllocatedItemSchema], default: [] },
    status: {
      type: String,
      enum: ['ACTIVE', 'CONVERTED', 'RELEASED', 'EXPIRED'],
      default: 'ACTIVE',
    },
    inventoryState: {
      type: String,
      enum: ['HELD', 'TRANSFERRED_TO_BOOKING', 'RELEASED'],
      default: 'HELD',
    },
    expiresAt: { type: Date, required: true },
    releasedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    collection: 'inventory_holds',
  },
);

inventoryHoldSchema.index({ status: 1, expiresAt: 1 });
inventoryHoldSchema.index({ customerId: 1, status: 1 });
inventoryHoldSchema.index({ 'allocatedItems.equipmentId': 1, status: 1 });

export const InventoryHoldModel =
  (mongoose.models.InventoryHold as mongoose.Model<InventoryHoldDoc> | undefined) ||
  mongoose.model<InventoryHoldDoc>('InventoryHold', inventoryHoldSchema);
