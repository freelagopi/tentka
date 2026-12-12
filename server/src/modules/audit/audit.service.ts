import { ClientSession, Types } from 'mongoose';
import { logger } from '../../config/logger';
import { AuditLogModel } from './audit.model';

export interface RecordAuditParams {
  actorId?: string | Types.ObjectId | null;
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
  session?: ClientSession;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  const doc = {
    actorId: params.actorId ? new Types.ObjectId(String(params.actorId)) : null,
    actorRole: params.actorRole,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    beforeState: params.beforeState ?? null,
    afterState: params.afterState ?? null,
    metadata: params.metadata ?? null,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    requestId: params.requestId,
  };

  if (params.session) {
    await AuditLogModel.create([doc], { session: params.session });
    return;
  }

  try {
    await AuditLogModel.create(doc);
  } catch (error) {
    logger.error('Failed to persist non-transactional audit log', {
      action: params.action,
      error,
    });
  }
}

export interface ListAuditLogsParams {
  page: number;
  limit: number;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  q?: string;
  startDate?: string;
  endDate?: string;
}

export async function listAuditLogs(params: ListAuditLogsParams) {
  const filter: Record<string, unknown> = {};
  if (params.action) {
    filter.action = params.action;
  }
  if (params.entityType) {
    filter.entityType = params.entityType;
  }
  if (params.entityId) {
    filter.entityId = params.entityId;
  }
  if (params.actorId && Types.ObjectId.isValid(params.actorId)) {
    filter.actorId = new Types.ObjectId(params.actorId);
  }
  if (params.startDate || params.endDate) {
    const createdFilter: Record<string, Date> = {};
    if (params.startDate) {
      createdFilter.$gte = new Date(`${params.startDate}T00:00:00.000Z`);
    }
    if (params.endDate) {
      createdFilter.$lte = new Date(`${params.endDate}T23:59:59.999Z`);
    }
    filter.createdAt = createdFilter;
  }
  if (params.q && params.q.trim()) {
    const escaped = params.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ action: rx }, { entityType: rx }, { entityId: rx }, { requestId: rx }];
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('actorId', 'fullName email role')
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}
