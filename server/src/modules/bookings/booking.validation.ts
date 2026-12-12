import { z } from 'zod';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const orderItemSchema = z
  .object({
    itemType: z.enum(['EQUIPMENT', 'PACKAGE']),
    sourceId: z.string().regex(objectIdRegex, 'Invalid sourceId'),
    quantity: z.coerce.number().int().min(1).max(100000),
  })
  .strict();

const coordinatesSchema = z
  .tuple([z.coerce.number().min(-180).max(180), z.coerce.number().min(-90).max(90)])
  .refine(([lng, lat]) => !(lng === 0 && lat === 0), {
    message: 'Valid delivery coordinates [lng, lat] are required',
  });

export const quotePreviewBodySchema = z
  .object({
    vendorId: z.string().regex(objectIdRegex, 'Invalid vendorId'),
    eventStartDate: z.string().regex(isoDateRegex, 'eventStartDate must be YYYY-MM-DD'),
    eventEndDate: z.string().regex(isoDateRegex, 'eventEndDate must be YYYY-MM-DD'),
    items: z.array(orderItemSchema).min(1).max(50),
    venueCoordinates: coordinatesSchema,
    paymentMode: z.enum(['ADVANCE', 'FULL']).default('ADVANCE'),
  })
  .strict();

export const createBookingBodySchema = z
  .object({
    vendorId: z.string().regex(objectIdRegex, 'Invalid vendorId'),
    eventType: z.string().trim().min(2).max(80),
    eventStartDate: z.string().regex(isoDateRegex, 'eventStartDate must be YYYY-MM-DD'),
    eventEndDate: z.string().regex(isoDateRegex, 'eventEndDate must be YYYY-MM-DD'),
    venueAddress: z.string().trim().min(5).max(400),
    venueCoordinates: coordinatesSchema,
    contactPhone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s-]{8,16}$/, 'Enter a valid contact phone number'),
    notes: z.string().trim().max(1000).optional().default(''),
    paymentMode: z.enum(['ADVANCE', 'FULL']).default('ADVANCE'),
    items: z.array(orderItemSchema).min(1).max(50),
    holdId: z.string().regex(objectIdRegex, 'Invalid holdId').optional(),
  })
  .strict();

export const bookingListQuerySchema = z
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

export const bookingIdParamSchema = z
  .object({
    id: z.string().regex(objectIdRegex, 'Invalid booking ID'),
  })
  .strict();

export const cancelBookingBodySchema = z
  .object({
    reason: z.string().trim().min(3, 'Please provide a brief cancellation reason').max(500),
  })
  .strict();
