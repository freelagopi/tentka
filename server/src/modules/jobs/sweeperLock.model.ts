import mongoose, { Document, Schema } from 'mongoose';

export interface SweeperLockDoc extends Document<string> {
  _id: string;
  ownerInstanceId: string;
  lockedUntil: Date;
  updatedAt: Date;
}

const sweeperLockSchema = new Schema<SweeperLockDoc>(
  {
    _id: { type: String, required: true },
    ownerInstanceId: { type: String, required: true },
    lockedUntil: { type: Date, required: true },
  },
  {
    timestamps: { createdAt: false, updatedAt: true },
    collection: 'sweeper_locks',
  },
);

export const SweeperLockModel =
  (mongoose.models.SweeperLock as mongoose.Model<SweeperLockDoc> | undefined) ||
  mongoose.model<SweeperLockDoc>('SweeperLock', sweeperLockSchema);
