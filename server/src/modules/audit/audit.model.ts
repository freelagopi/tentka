import mongoose, { Document, Schema, Types } from 'mongoose';
import { redactSensitiveData } from '../../config/logger';

export interface AuditLogDoc extends Document {
  actorId?: Types.ObjectId | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<AuditLogDoc>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, required: true, default: 'ANONYMOUS' },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, trim: true },
    beforeState: {
      type: Schema.Types.Mixed,
      default: null,
      set: (val: unknown) => (val ? redactSensitiveData(val) : null),
    },
    afterState: {
      type: Schema.Types.Mixed,
      default: null,
      set: (val: unknown) => (val ? redactSensitiveData(val) : null),
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: null,
      set: (val: unknown) => (val ? redactSensitiveData(val) : null),
    },
    ipAddress: { type: String },
    userAgent: { type: String },
    requestId: { type: String },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'audit_logs',
  },
);

auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export const AuditLogModel =
  (mongoose.models.AuditLog as mongoose.Model<AuditLogDoc> | undefined) ||
  mongoose.model<AuditLogDoc>('AuditLog', auditLogSchema);
