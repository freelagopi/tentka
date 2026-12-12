import { Request, Response } from 'express';
import { BadRequestError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  acceptCustomerQuotation,
  createCustomerQuotation,
  getScopedQuotationDetail,
  listCustomerQuotations,
  rejectCustomerQuotation,
} from './quotation.service';

export const createQuotationController = asyncHandler(async (req: Request, res: Response) => {
  const quotation = await createCustomerQuotation({
    customerId: req.auth!.userId,
    vendorId: req.body.vendorId,
    eventType: req.body.eventType,
    eventStartDate: req.body.eventStartDate,
    eventEndDate: req.body.eventEndDate,
    venueAddress: req.body.venueAddress,
    venueCoordinates: req.body.venueCoordinates,
    contactPhone: req.body.contactPhone,
    customerNotes: req.body.customerNotes,
    items: req.body.items,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: 'Custom quotation request submitted',
    data: { quotation },
  });
});

export const listMyQuotationsController = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as { status: string; page: number; limit: number };
  const result = await listCustomerQuotations({
    customerId: req.auth!.userId,
    status: query.status,
    page: query.page,
    limit: query.limit,
  });

  res.status(200).json({
    success: true,
    message: 'Customer quotations retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getQuotationDetailController = asyncHandler(async (req: Request, res: Response) => {
  const quotation = await getScopedQuotationDetail({
    quotationId: req.params.id,
    actorUserId: req.auth!.userId,
    actorRole: req.auth!.role,
    actorVendorId: req.auth!.vendorId,
  });

  res.status(200).json({
    success: true,
    message: 'Quotation details retrieved',
    data: { quotation },
  });
});

export const rejectMyQuotationController = asyncHandler(async (req: Request, res: Response) => {
  const quotation = await rejectCustomerQuotation({
    quotationId: req.params.id,
    customerId: req.auth!.userId,
    reason: req.body.reason,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'Quotation rejected',
    data: { quotation },
  });
});

export const acceptMyQuotationController = asyncHandler(async (req: Request, res: Response) => {
  const idempotencyKey = (req.get('idempotency-key') ?? '').trim();
  if (!idempotencyKey) {
    throw new BadRequestError(
      'Idempotency-Key header is required when accepting a quotation.',
      'MISSING_IDEMPOTENCY_KEY',
    );
  }

  const result = await acceptCustomerQuotation({
    quotationId: req.params.id,
    customerId: req.auth!.userId,
    idempotencyKey,
    paymentMode: req.body.paymentMode,
    requestId: req.requestId,
    ipAddress: req.ip,
  });

  res.status(result.replayed ? 200 : 201).json({
    success: true,
    message: result.replayed
      ? 'Idempotent quotation acceptance replay returned existing booking'
      : 'Quotation accepted and converted to booking with reserved inventory',
    data: result,
  });
});
