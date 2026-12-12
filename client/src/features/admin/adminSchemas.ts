import { z } from 'zod';

export const adminCategoryFormSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens only'),
  description: z.string().trim().max(300).default(''),
  iconName: z.string().trim().min(1).max(50).default('Tent'),
  displayOrder: z.coerce.number().int().min(0).max(9999),
  isActive: z.boolean().default(true),
});

export const adminPlatformConfigFormSchema = z.object({
  defaultCommissionBps: z.coerce.number().int().min(0).max(5000),
  defaultAdvancePercent: z.coerce.number().int().min(10).max(100),
  holdDurationMinutes: z.coerce.number().int().min(1).max(60),
  pendingPaymentDeadlineMinutes: z.coerce.number().int().min(1).max(60),
  defaultVendorApprovalSlaHours: z.coerce.number().int().min(1).max(72),
  maxBookingDurationDays: z.coerce.number().int().min(1).max(90),
  maxAdvanceBookingDays: z.coerce.number().int().min(7).max(730),
  roadDetourMultiplierBps: z.coerce.number().int().min(10000).max(20000),
});

export const adminVendorCommissionFormSchema = z.object({
  usePlatformDefault: z.boolean(),
  commissionRateBps: z.coerce.number().int().min(0).max(5000).optional(),
  reason: z.string().trim().max(400).optional().default(''),
});

export function formatBpsToPercent(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return 'Platform Default';
  return `${(bps / 100).toFixed(2)}%`;
}
