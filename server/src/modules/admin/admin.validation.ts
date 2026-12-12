import { z } from 'zod';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const adminVendorIdParamSchema = z
  .object({
    id: z.string().regex(objectIdRegex, 'Invalid identifier'),
  })
  .strict();

export const adminKycDocParamsSchema = z
  .object({
    id: z.string().regex(objectIdRegex, 'Invalid vendor identifier'),
    docId: z.string().regex(objectIdRegex, 'Invalid KYC document identifier'),
  })
  .strict();

export const adminAnalyticsQuerySchema = z
  .object({
    startDate: z.string().regex(isoDateRegex, 'startDate must be YYYY-MM-DD').optional(),
    endDate: z.string().regex(isoDateRegex, 'endDate must be YYYY-MM-DD').optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.startDate !== undefined) !== (val.endDate !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Both startDate and endDate are required when filtering analytics by date range.',
      });
    }
    if (val.startDate && val.endDate && val.startDate > val.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'endDate cannot be earlier than startDate.',
      });
    }
  });

export const adminListVendorsQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    approvalStatus: z
      .enum(['ALL', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'])
      .default('ALL'),
    kycStatus: z.enum(['ALL', 'NOT_SUBMITTED', 'SUBMITTED', 'VERIFIED', 'REJECTED']).default('ALL'),
    sort: z.enum(['newest', 'oldest', 'name', 'updated']).default('newest'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(15),
  })
  .strict();

export const adminVendorApprovalBodySchema = z
  .object({
    status: z.enum(['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED']),
    expectedCurrentStatus: z
      .enum(['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'])
      .optional(),
    reason: z.string().trim().max(600).optional().default(''),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      (val.status === 'REJECTED' || val.status === 'SUSPENDED') &&
      val.reason.trim().length < 10
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message:
          'A clear reason of at least 10 characters is required to reject or suspend a vendor.',
      });
    }
  });

export const adminVendorCommissionBodySchema = z
  .object({
    commissionRateBps: z.coerce.number().int().min(0).max(5000).nullable(),
    reason: z.string().trim().max(400).optional().default(''),
  })
  .strict();

export const adminListKycQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    verificationStatus: z
      .enum(['ALL', 'NOT_SUBMITTED', 'SUBMITTED', 'VERIFIED', 'REJECTED'])
      .default('SUBMITTED'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(15),
  })
  .strict();

export const adminKycDecisionBodySchema = z
  .object({
    decision: z.enum(['VERIFIED', 'REJECTED']),
    reason: z.string().trim().max(600).optional().default(''),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.decision === 'REJECTED' && val.reason.trim().length < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A clear rejection reason of at least 10 characters is required.',
      });
    }
  });

export const adminListCustomersQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    status: z.enum(['ALL', 'ACTIVE', 'SUSPENDED']).default('ALL'),
    sort: z.enum(['newest', 'oldest', 'name']).default('newest'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(15),
  })
  .strict();

export const adminCustomerStatusBodySchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters').max(500),
  })
  .strict();

export const adminCreateCategoryBodySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Slug must contain lowercase alphanumeric words separated by hyphens',
      ),
    description: z.string().trim().max(300).default(''),
    iconName: z.string().trim().min(1).max(50).default('Tent'),
    image: z
      .object({
        publicId: z.string().trim().min(1).max(300),
        url: z.string().trim().url(),
      })
      .strict()
      .optional(),
    displayOrder: z.coerce.number().int().min(0).max(9999).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const adminUpdateCategoryBodySchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Slug must contain lowercase alphanumeric words separated by hyphens',
      )
      .optional(),
    description: z.string().trim().max(300).optional(),
    iconName: z.string().trim().min(1).max(50).optional(),
    image: z
      .object({
        publicId: z.string().trim().min(1).max(300),
        url: z.string().trim().url(),
      })
      .strict()
      .nullable()
      .optional(),
    displayOrder: z.coerce.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const adminUpdateConfigBodySchema = z
  .object({
    defaultCommissionBps: z.coerce.number().int().min(0).max(5000).optional(),
    defaultAdvancePercent: z.coerce.number().int().min(10).max(100).optional(),
    holdDurationMinutes: z.coerce.number().int().min(1).max(60).optional(),
    pendingPaymentDeadlineMinutes: z.coerce.number().int().min(1).max(60).optional(),
    defaultVendorApprovalSlaHours: z.coerce.number().int().min(1).max(72).optional(),
    maxBookingDurationDays: z.coerce.number().int().min(1).max(90).optional(),
    maxAdvanceBookingDays: z.coerce.number().int().min(7).max(730).optional(),
    roadDetourMultiplierBps: z.coerce.number().int().min(10000).max(20000).optional(),
    cancellationRules: z
      .array(
        z
          .object({
            hoursBeforeEvent: z.coerce.number().int().min(0).max(2160),
            refundPercent: z.coerce.number().int().min(0).max(100),
          })
          .strict(),
      )
      .min(1)
      .max(10)
      .optional(),
  })
  .strict();

export const adminAuditLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    action: z.string().trim().max(80).optional(),
    entityType: z.string().trim().max(80).optional(),
    entityId: z.string().trim().max(120).optional(),
    actorId: z.string().regex(objectIdRegex, 'Invalid actorId').optional(),
    q: z.string().trim().max(120).optional(),
    startDate: z.string().regex(isoDateRegex, 'startDate must be YYYY-MM-DD').optional(),
    endDate: z.string().regex(isoDateRegex, 'endDate must be YYYY-MM-DD').optional(),
  })
  .strict();

export const adminBookingsQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    status: z
      .enum([
        'ALL',
        'PENDING_PAYMENT',
        'AWAITING_VENDOR_APPROVAL',
        'CONFIRMED',
        'PREPARING',
        'DISPATCHED',
        'SETUP_COMPLETED',
        'EVENT_ACTIVE',
        'PICKUP_SCHEDULED',
        'COMPLETED',
        'CANCELLED',
        'REJECTED',
        'AUTO_REJECTED',
        'EXPIRED',
      ])
      .default('ALL'),
    inventoryState: z.enum(['ALL', 'NONE', 'ALLOCATED', 'RELEASED']).default('ALL'),
    vendorId: z.string().regex(objectIdRegex, 'Invalid vendorId').optional(),
    customerId: z.string().regex(objectIdRegex, 'Invalid customerId').optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(15),
  })
  .strict();
