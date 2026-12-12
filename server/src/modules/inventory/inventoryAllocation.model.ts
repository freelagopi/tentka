import mongoose, { Document, Schema, Types } from 'mongoose';

export interface InventoryAllocationDoc extends Document {
  _id: Types.ObjectId;
  equipmentId: Types.ObjectId;
  vendorId: Types.ObjectId;
  allocationDate: string; // YYYY-MM-DD in vendor timezone
  confirmedQuantity: number;
  heldQuantity: number;
  updatedAt: Date;
}

const inventoryAllocationSchema = new Schema<InventoryAllocationDoc>(
  {
    equipmentId: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    vendorId: { type: Schema.Types.ObjectId, ref: 'Vendor', required: true },
    allocationDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    confirmedQuantity: { type: Number, required: true, default: 0, min: 0 },
    heldQuantity: { type: Number, required: true, default: 0, min: 0 },
  },
  {
    timestamps: { createdAt: false, updatedAt: true },
    collection: 'inventory_allocations',
  },
);

// Unique compound index enforcing single allocation document per (equipment, date)
inventoryAllocationSchema.index({ equipmentId: 1, allocationDate: 1 }, { unique: true });
inventoryAllocationSchema.index({ vendorId: 1, allocationDate: 1 });

export const InventoryAllocationModel =
  (mongoose.models.InventoryAllocation as mongoose.Model<InventoryAllocationDoc> | undefined) ||
  mongoose.model<InventoryAllocationDoc>('InventoryAllocation', inventoryAllocationSchema);
