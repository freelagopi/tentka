import { z } from 'zod';

const optionalBoolean = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => (typeof v === 'boolean' ? v : v === 'true'))
  .optional();

const calendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const nearbyDiscoveryQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.optional(),
    q: z.string().trim().max(100).optional(),
    categoryId: z
      .string()
      .regex(/^[a-fA-F0-9]{24}$/, 'Invalid categoryId')
      .optional(),
    minPricePaise: z.coerce.number().int().min(0).optional(),
    maxPricePaise: z.coerce.number().int().min(0).optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    maxDistanceMeters: z.coerce.number().int().min(1000).max(200000).optional(),
    availableOnly: optionalBoolean,
    sort: z.enum(['distance', 'rating', 'price_asc', 'price_desc']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.lat !== undefined) !== (val.lng !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lat'],
        message: 'Both lat and lng must be provided together for geospatial discovery.',
      });
    }
    if ((val.startDate !== undefined) !== (val.endDate !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Both startDate and endDate must be provided together.',
      });
    }
    if (
      val.minPricePaise !== undefined &&
      val.maxPricePaise !== undefined &&
      val.minPricePaise > val.maxPricePaise
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minPricePaise'],
        message: 'minPricePaise cannot exceed maxPricePaise.',
      });
    }
  });

export const featuredDiscoveryQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.optional(),
    limit: z.coerce.number().int().min(1).max(20).default(8),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.lat !== undefined) !== (val.lng !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lat'],
        message: 'Both lat and lng must be provided together.',
      });
    }
    if ((val.startDate !== undefined) !== (val.endDate !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Both startDate and endDate must be provided together.',
      });
    }
  });

export const vendorStorefrontParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'Invalid vendor slug'),
});

export const vendorStorefrontQuerySchema = z
  .object({
    startDate: calendarDateSchema.optional(),
    endDate: calendarDateSchema.optional(),
    categoryId: z
      .string()
      .regex(/^[a-fA-F0-9]{24}$/, 'Invalid categoryId')
      .optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.startDate !== undefined) !== (val.endDate !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Both startDate and endDate must be provided together.',
      });
    }
  });

export type NearbyDiscoveryQuery = z.infer<typeof nearbyDiscoveryQuerySchema>;
export type FeaturedDiscoveryQuery = z.infer<typeof featuredDiscoveryQuerySchema>;
