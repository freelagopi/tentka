import { z } from 'zod';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const quotationItemInputSchema = z
  .object({
    itemType: z.enum(['EQUIPMENT', 'PACKAGE']),
    sourceId: z.string().regex(objectIdRegex, 'Invalid sourceId'),
    quantity: z.coerce.number().int().min(1).max(100000),
  })
  .strict();

export const createQuotationBodySchema = z
  .object({
    vendorId: z.string().regex(objectIdRegex, 'Invalid vendorId'),
    eventType: z.string().trim().min(2).max(80),
    eventStartDate: z.string().regex(isoDateRegex, 'eventStartDate must be YYYY-MM-DD'),
    eventEndDate: z.string().regex(isoDateRegex, 'eventEndDate must be YYYY-MM-DD'),
    venueAddress: z.string().trim().min(5).max(400),
    venueCoordinates: z
      .tuple([z.coerce.number().min(-180).max(180), z.coerce.number().min(-90).max(90)])
      .refine(([lng, lat]) => !(lng === 0 && lat === 0), {
        message: 'Valid venue coordinates are required',
      }),
    contactPhone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s-]{8,16}$/, 'Enter a valid contact phone number'),
    customerNotes: z.string().trim().max(1000).optional().default(''),
    items: z.array(quotationItemInputSchema).min(1).max(50),
  })
  .strict();

export const quotationListQuerySchema = z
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

export const quotationIdParamSchema = z
  .object({
    id: z.string().regex(objectIdRegex, 'Invalid quotation ID'),
  })
  .strict();

export const acceptQuotationBodySchema = z
  .object({
    paymentMode: z.enum(['ADVANCE', 'FULL']).default('ADVANCE'),
  })
  .strict();

export const rejectQuotationBodySchema = z
  .object({
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
