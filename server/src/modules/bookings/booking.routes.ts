import { Router } from 'express';
import { authenticateJwt, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validateRequest';
import {
  cancelMyBookingController,
  createBookingController,
  getBookingDetailController,
  listMyBookingsController,
  previewBookingQuoteController,
} from './booking.controller';
import {
  bookingIdParamSchema,
  bookingListQuerySchema,
  cancelBookingBodySchema,
  createBookingBodySchema,
  quotePreviewBodySchema,
} from './booking.validation';

export const bookingRouter = Router();

bookingRouter.use(authenticateJwt);

/**
 * @openapi
 * /bookings/quote-preview:
 *   post:
 *     summary: Preview authoritative server-side BigInt booking pricing and informational stock
 *     tags: [Bookings]
 *     security:
 *       - bearerAuth: []
 */
bookingRouter.post(
  '/quote-preview',
  authorizeRoles('CUSTOMER'),
  validateRequest({ body: quotePreviewBodySchema }),
  previewBookingQuoteController,
);

/**
 * @openapi
 * /bookings:
 *   post:
 *     summary: Create booking atomically with idempotency protection and inventory allocation
 *     tags: [Bookings]
 *     security:
 *       - bearerAuth: []
 */
bookingRouter.post(
  '/',
  authorizeRoles('CUSTOMER'),
  validateRequest({ body: createBookingBodySchema }),
  createBookingController,
);

bookingRouter.get(
  '/my',
  authorizeRoles('CUSTOMER'),
  validateRequest({ query: bookingListQuerySchema }),
  listMyBookingsController,
);

bookingRouter.get(
  '/:id',
  authorizeRoles('CUSTOMER', 'VENDOR', 'SUPER_ADMIN'),
  validateRequest({ params: bookingIdParamSchema }),
  getBookingDetailController,
);

bookingRouter.post(
  '/:id/cancel',
  authorizeRoles('CUSTOMER'),
  validateRequest({ params: bookingIdParamSchema, body: cancelBookingBodySchema }),
  cancelMyBookingController,
);
