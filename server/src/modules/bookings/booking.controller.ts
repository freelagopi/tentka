import { Request, Response } from 'express';
import { BadRequestError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  cancelCustomerBooking,
  createCustomerBooking,
  getScopedBookingDetail,
  listCustomerBookings,
  previewBookingQuote,
} from './booking.service';

export const previewBookingQuoteController = asyncHandler(async (req: Request, res: Response) => {
  const quote = await previewBookingQuote(req.body);
  res.status(200).json({
    success: true,
    message: 'Authoritative booking pricing estimate computed',
    data: { quote },
  });
});

export const createBookingController = asyncHandler(async (req: Request, res: Response) => {
  const idempotencyKey = (req.get('idempotency-key') ?? '').trim();
  if (!idempotencyKey) {
    throw new BadRequestError(
      'Idempotency-Key header is required for booking creation.',
      'MISSING_IDEMPOTENCY_KEY',
    );
  }

  const result = await createCustomerBooking({
    customerId: req.auth!.userId,
    idempotencyKey,
    vendorId: req.body.vendorId,
    eventType: req.body.eventType,
    eventStartDate: req.body.eventStartDate,
    eventEndDate: req.body.eventEndDate,
    venueAddress: req.body.venueAddress,
    venueCoordinates: req.body.venueCoordinates,
    contactPhone: req.body.contactPhone,
    notes: req.body.notes,
    paymentMode: req.body.paymentMode,
    items: req.body.items,
    holdId: req.body.holdId,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.status(result.replayed ? 200 : 201).json({
    success: true,
    message: result.replayed
      ? 'Idempotent booking replay returned committed record'
      : 'Booking created and inventory allocated',
    data: {
      booking: result.booking,
      replayed: result.replayed,
    },
  });
});

export const listMyBookingsController = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as { status: string; page: number; limit: number };
  const result = await listCustomerBookings({
    customerId: req.auth!.userId,
    status: query.status,
    page: query.page,
    limit: query.limit,
  });

  res.status(200).json({
    success: true,
    message: 'Customer bookings retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getBookingDetailController = asyncHandler(async (req: Request, res: Response) => {
  const booking = await getScopedBookingDetail({
    bookingId: req.params.id,
    actorUserId: req.auth!.userId,
    actorRole: req.auth!.role,
    actorVendorId: req.auth!.vendorId,
  });

  res.status(200).json({
    success: true,
    message: 'Booking details retrieved',
    data: { booking },
  });
});

export const cancelMyBookingController = asyncHandler(async (req: Request, res: Response) => {
  const booking = await cancelCustomerBooking({
    bookingId: req.params.id,
    customerId: req.auth!.userId,
    reason: req.body.reason,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Booking cancelled and inventory released',
    data: { booking },
  });
});
