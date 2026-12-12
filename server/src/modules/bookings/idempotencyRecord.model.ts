import mongoose, { Document, Schema, Types } from 'mongoose';

export type IdempotencyScope = 'BOOKING' | 'QUOTATION_ACCEPT' | 'PAYMENT_ORDER' | 'REFUND';

export interface IdempotencyRecordDoc extends Document {
  _id: Types.ObjectId;
  scope: IdempotencyScope;
  key: string;
  userId: Types.ObjectId;
  requestHash: string;
  responseStatus: number;
  responseBody: Record<string, unknown>;
  expiresAt: Date;
  createdAt: Date;
}

const idempotencyRecordSchema = new Schema<IdempotencyRecordDoc>(
  {
    scope: {
      type: String,
      enum: ['BOOKING', 'QUOTATION_ACCEPT', 'PAYMENT_ORDER', 'REFUND'],
      required: true,
    },
    key: { type: String, required: true, trim: true, maxlength: 160 },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requestHash: { type: String, required: true },
    responseStatus: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'idempotency_records',
  },
);

idempotencyRecordSchema.index({ scope: 1, userId: 1, key: 1 }, { unique: true });
idempotencyRecordSchema.index({ expiresAt: 1 });

export const IdempotencyRecordModel =
  (mongoose.models.IdempotencyRecord as mongoose.Model<IdempotencyRecordDoc> | undefined) ||
  mongoose.model<IdempotencyRecordDoc>('IdempotencyRecord', idempotencyRecordSchema);
