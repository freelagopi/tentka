import { z } from 'zod';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

export const idParamSchema = z.object({
  id: z.string().regex(objectIdRegex, 'Invalid identifier'),
});

export const docIdParamSchema = z.object({
  docId: z.string().regex(objectIdRegex, 'Invalid document identifier'),
});

const mediaAssetSchema = z
  .object({
    publicId: z.string().trim().min(1).max(300),
    url: z.string().trim().url('Image URL must be a valid URL'),
  })
  .strict();

const equipmentImageSchema = z
  .object({
    publicId: z.string().trim().min(1).max(300),
    url: z.string().trim().url('Image URL must be a valid URL'),
    isPrimary: z.boolean().default(false),
  })
  .strict();

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const updateVendorProfileBodySchema = z
  .object({
    businessName: z.string().trim().min(2).max(140).optional(),
    ownerName: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    contactEmail: z
      .string()
      .trim()
      .email('Valid contact email required')
      .or(z.literal(''))
      .optional(),
    contactPhone: z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, 'Contact phone must be a 10-digit Indian mobile number')
      .or(z.literal(''))
      .optional(),
    timezone: z
      .string()
      .trim()
      .refine(isValidIanaTimezone, 'Invalid IANA timezone identifier')
      .optional(),
    logo: mediaAssetSchema.nullable().optional(),
    bannerImages: z.array(mediaAssetSchema).max(5).optional(),
    address: z
      .object({
        line1: z.string().trim().min(3).max(200),
        landmark: z.string().trim().max(120).optional().default(''),
        city: z.string().trim().min(2).max(80),
        state: z.string().trim().min(2).max(80),
        pincode: z
          .string()
          .trim()
          .regex(/^\d{6}$/, 'PIN code must be 6 digits'),
      })
      .strict()
      .optional(),
    coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).optional(),
    serviceRadiusKm: z.coerce.number().int().min(1).max(200).optional(),
    operatingHours: z
      .object({
        openTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format HH:MM required'),
        closeTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format HH:MM required'),
        daysOpen: z.array(z.string().trim().min(2).max(12)).min(1).max(7),
      })
      .strict()
      .optional(),
    policies: z
      .object({
        setupPolicyNote: z.string().trim().max(600).optional().default(''),
        pickupPolicyNote: z.string().trim().max(600).optional().default(''),
      })
      .strict()
      .optional(),
    pricingConfig: z
      .object({
        baseDeliveryFeePaise: z.coerce.number().int().min(0).max(50_000_000).optional(),
        perKmDeliveryFeePaise: z.coerce.number().int().min(0).max(5_000_000).optional(),
        defaultInstallationFeePaise: z.coerce.number().int().min(0).max(50_000_000).optional(),
        advancePaymentPercent: z.coerce.number().int().min(10).max(100).optional(),
        gstRegistered: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const equipmentListQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    categoryId: z.string().regex(objectIdRegex, 'Invalid categoryId').optional(),
    status: z.enum(['active', 'unavailable', 'archived', 'all']).default('active'),
    sort: z.enum(['newest', 'name', 'rate_asc', 'rate_desc', 'stock_asc']).default('newest'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict();

export const equipmentCreateBodySchema = z
  .object({
    categoryId: z.string().regex(objectIdRegex, 'Valid categoryId is required'),
    name: z.string().trim().min(2).max(140),
    description: z.string().trim().max(2000).default(''),
    specifications: z
      .array(
        z
          .object({
            key: z.string().trim().min(1).max(60),
            value: z.string().trim().min(1).max(120),
          })
          .strict(),
      )
      .max(20)
      .default([]),
    images: z.array(equipmentImageSchema).max(8).default([]),
    totalQuantity: z.coerce.number().int().min(0).max(100000),
    dailyRatePaise: z.coerce.number().int().min(100).max(100_000_000),
    securityDepositPaise: z.coerce.number().int().min(0).max(100_000_000).default(0),
    installationChargePaise: z.coerce.number().int().min(0).max(50_000_000).default(0),
    setupBufferDays: z.coerce.number().int().min(0).max(14).default(1),
    pickupBufferDays: z.coerce.number().int().min(0).max(14).default(1),
    minOrderQuantity: z.coerce.number().int().min(1).max(10000).default(1),
    unitLabel: z.string().trim().min(1).max(30).default('Piece'),
    isAvailable: z.boolean().default(true),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.totalQuantity > 0 && val.minOrderQuantity > val.totalQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minOrderQuantity'],
        message: 'Minimum order quantity cannot exceed total stock quantity.',
      });
    }
  });

export const equipmentUpdateBodySchema = z
  .object({
    categoryId: z.string().regex(objectIdRegex, 'Valid categoryId is required').optional(),
    name: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(2000).optional(),
    specifications: z
      .array(
        z
          .object({
            key: z.string().trim().min(1).max(60),
            value: z.string().trim().min(1).max(120),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    images: z.array(equipmentImageSchema).max(8).optional(),
    totalQuantity: z.coerce.number().int().min(0).max(100000).optional(),
    dailyRatePaise: z.coerce.number().int().min(100).max(100_000_000).optional(),
    securityDepositPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
    installationChargePaise: z.coerce.number().int().min(0).max(50_000_000).optional(),
    setupBufferDays: z.coerce.number().int().min(0).max(14).optional(),
    pickupBufferDays: z.coerce.number().int().min(0).max(14).optional(),
    minOrderQuantity: z.coerce.number().int().min(1).max(10000).optional(),
    unitLabel: z.string().trim().min(1).max(30).optional(),
    isAvailable: z.boolean().optional(),
  })
  .strict();

export const packageListQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    status: z.enum(['active', 'inactive', 'archived', 'all']).default('active'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict();

const packageItemInputSchema = z
  .object({
    equipmentId: z.string().regex(objectIdRegex, 'Invalid equipmentId'),
    quantity: z.coerce.number().int().min(1).max(100000),
  })
  .strict();

export const packageCreateBodySchema = z
  .object({
    name: z.string().trim().min(2).max(140),
    description: z.string().trim().max(1500).default(''),
    eventType: z.string().trim().min(2).max(60),
    guestCapacity: z.coerce.number().int().min(1).max(50000).default(100),
    images: z.array(mediaAssetSchema).max(6).default([]),
    items: z
      .array(packageItemInputSchema)
      .min(1, 'At least one equipment item is required')
      .max(30),
    packageDailyRatePaise: z.coerce.number().int().min(100).max(200_000_000),
    installationChargePaise: z.coerce.number().int().min(0).max(50_000_000).default(0),
    securityDepositPaise: z.coerce.number().int().min(0).max(100_000_000).default(0),
    setupBufferDays: z.coerce.number().int().min(0).max(14).default(1),
    pickupBufferDays: z.coerce.number().int().min(0).max(14).default(1),
    isActive: z.boolean().default(true),
  })
  .strict();

export const packageUpdateBodySchema = z
  .object({
    name: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(1500).optional(),
    eventType: z.string().trim().min(2).max(60).optional(),
    guestCapacity: z.coerce.number().int().min(1).max(50000).optional(),
    images: z.array(mediaAssetSchema).max(6).optional(),
    items: z.array(packageItemInputSchema).min(1).max(30).optional(),
    packageDailyRatePaise: z.coerce.number().int().min(100).max(200_000_000).optional(),
    installationChargePaise: z.coerce.number().int().min(0).max(50_000_000).optional(),
    securityDepositPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
    setupBufferDays: z.coerce.number().int().min(0).max(14).optional(),
    pickupBufferDays: z.coerce.number().int().min(0).max(14).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const availabilityQuerySchema = z
  .object({
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD'),
    quantity: z.coerce.number().int().min(1).max(10000).default(1),
  })
  .strict();

export const vendorCalendarQuerySchema = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-\d{2}$/, 'month must be YYYY-MM')
      .optional(),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    equipmentId: z.string().regex(objectIdRegex, 'Invalid equipmentId').optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.startDate !== undefined) !== (val.endDate !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Both startDate and endDate are required when querying custom calendar range.',
      });
    }
  });

export const submitKycDetailsBodySchema = z
  .object({
    panNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid 10-character PAN (e.g. ABCDE1234F)'),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN')
      .or(z.literal(''))
      .optional(),
    businessRegistrationNumber: z.string().trim().max(80).optional().default(''),
    bankAccountName: z.string().trim().min(2).max(120),
    bankAccountNumber: z
      .string()
      .trim()
      .regex(/^\d{9,18}$/, 'Bank account number must be 9 to 18 digits'),
    ifscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid 11-character IFSC code'),
  })
  .strict();

export const uploadKycDocBodySchema = z
  .object({
    docType: z.enum(['PAN', 'GST', 'BANK_PROOF', 'SHOP_LICENSE']),
  })
  .strict();

export const vendorBookingListQuerySchema = z
  .object({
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
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(15),
  })
  .strict();

export const vendorBookingDecisionBodySchema = z
  .object({
    decision: z.enum(['CONFIRMED', 'REJECTED']),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.decision === 'REJECTED' && (!val.reason || val.reason.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A rejection reason of at least 5 characters is required.',
      });
    }
  });

export const vendorBookingStatusBodySchema = z
  .object({
    nextStatus: z.enum([
      'PREPARING',
      'DISPATCHED',
      'SETUP_COMPLETED',
      'EVENT_ACTIVE',
      'PICKUP_SCHEDULED',
      'COMPLETED',
    ]),
    note: z.string().trim().max(400).optional(),
  })
  .strict();

export const vendorQuotationListQuerySchema = z
  .object({
    status: z
      .enum([
        'ALL',
        'REQUESTED',
        'QUOTED',
        'ACCEPTED',
        'DECLINED_BY_VENDOR',
        'REJECTED_BY_CUSTOMER',
        'EXPIRED',
        'CONVERTED',
      ])
      .default('ALL'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(15),
  })
  .strict();

export const vendorRespondQuotationBodySchema = z
  .object({
    action: z.enum(['QUOTE', 'DECLINE']),
    items: z
      .array(
        z
          .object({
            itemType: z.enum(['EQUIPMENT', 'PACKAGE']),
            sourceId: z.string().regex(objectIdRegex, 'Invalid sourceId'),
            quantity: z.coerce.number().int().min(1).max(100000),
            customUnitDailyRatePaise: z.coerce.number().int().min(0).max(200_000_000).optional(),
            customInstallationChargePaise: z.coerce
              .number()
              .int()
              .min(0)
              .max(50_000_000)
              .optional(),
            customSecurityDepositPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(50)
      .optional(),
    discountPaise: z.coerce.number().int().min(0).max(500_000_000).optional().default(0),
    validHours: z.coerce.number().int().min(1).max(336).optional().default(72),
    vendorResponseNotes: z.string().trim().max(1000).optional().default(''),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.action === 'QUOTE' && (!val.items || val.items.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['items'],
        message: 'At least one quotation line item is required when issuing a quote.',
      });
    }
    if (val.action === 'DECLINE' && val.vendorResponseNotes.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['vendorResponseNotes'],
        message: 'Please provide a decline note of at least 5 characters.',
      });
    }
  });
