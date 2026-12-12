import mongoose, { Document, Schema, Types } from 'mongoose';

export type OutboxEventStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'DEAD_LETTER';

export interface OutboxEventDoc extends Document {
  _id: Types.ObjectId;
  eventType: string;
  aggregateType: 'Booking' | 'InventoryHold' | 'Quotation' | 'Refund';
  aggregateId: string;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lockedUntil: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const outboxEventSchema = new Schema<OutboxEventDoc>(
  {
    eventType: { type: String, required: true, trim: true },
    aggregateType: {
      type: String,
      enum: ['Booking', 'InventoryHold', 'Quotation', 'Refund'],
      required: true,
    },
    aggregateId: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'DEAD_LETTER'],
      default: 'PENDING',
    },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 5, min: 1 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  {
    timestamps: true,
    collection: 'outbox_events',
  },
);

outboxEventSchema.index({ status: 1, nextAttemptAt: 1, lockedUntil: 1 });
outboxEventSchema.index({ aggregateType: 1, aggregateId: 1, createdAt: -1 });

export const OutboxEventModel =
  (mongoose.models.OutboxEvent as mongoose.Model<OutboxEventDoc> | undefined) ||
  mongoose.model<OutboxEventDoc>('OutboxEvent', outboxEventSchema);
