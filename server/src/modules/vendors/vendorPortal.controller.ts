import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  decideVendorBooking,
  getScopedBookingDetail,
  listVendorBookings,
  updateVendorBookingFulfillment,
} from '../bookings/booking.service';
import { getVendorScopedEquipmentAvailability } from '../inventory/inventoryRead.service';
import {
  getScopedQuotationDetail,
  listVendorQuotations,
  respondVendorQuotation,
} from '../quotations/quotation.service';
import {
  archiveVendorEquipment,
  archiveVendorPackage,
  createVendorEquipment,
  createVendorPackage,
  getVendorDashboardOverview,
  getVendorEquipmentById,
  getVendorInventoryCalendar,
  getVendorKycDocSignedUrl,
  getVendorKycSummary,
  getVendorPackageAvailability,
  listVendorEquipment,
  listVendorPackages,
  submitVendorKycDetails,
  updateVendorBusinessProfile,
  updateVendorEquipment,
  updateVendorPackage,
  uploadVendorKycDoc,
  uploadVendorMarketplaceMedia,
} from './vendorPortal.service';

function buildMeta(req: Request) {
  return {
    userId: req.auth!.userId,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.requestId,
  };
}

export const vendorDashboardController = asyncHandler(async (req: Request, res: Response) => {
  const data = await getVendorDashboardOverview(req.vendor!);
  res.status(200).json({
    success: true,
    message: 'Vendor dashboard overview retrieved',
    data,
  });
});

export const updateVendorProfileController = asyncHandler(async (req: Request, res: Response) => {
  const vendor = await updateVendorBusinessProfile(req.vendor!, req.body, buildMeta(req));
  res.status(200).json({
    success: true,
    message: 'Business profile updated successfully',
    data: { vendor },
  });
});

export const listVendorEquipmentController = asyncHandler(async (req: Request, res: Response) => {
  const result = await listVendorEquipment(
    req.vendor!,
    req.query as unknown as Parameters<typeof listVendorEquipment>[1],
  );
  res.status(200).json({
    success: true,
    message: 'Vendor equipment catalogue retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getVendorEquipmentController = asyncHandler(async (req: Request, res: Response) => {
  const equipment = await getVendorEquipmentById(req.vendor!, req.params.id);
  res.status(200).json({
    success: true,
    message: 'Equipment retrieved',
    data: { equipment },
  });
});

export const createVendorEquipmentController = asyncHandler(async (req: Request, res: Response) => {
  const equipment = await createVendorEquipment(req.vendor!, req.body, buildMeta(req));
  res.status(201).json({
    success: true,
    message: 'Equipment created',
    data: { equipment },
  });
});

export const updateVendorEquipmentController = asyncHandler(async (req: Request, res: Response) => {
  const equipment = await updateVendorEquipment(
    req.vendor!,
    req.params.id,
    req.body,
    buildMeta(req),
  );
  res.status(200).json({
    success: true,
    message: 'Equipment updated',
    data: { equipment },
  });
});

export const archiveVendorEquipmentController = asyncHandler(
  async (req: Request, res: Response) => {
    const equipment = await archiveVendorEquipment(req.vendor!, req.params.id, buildMeta(req));
    res.status(200).json({
      success: true,
      message: 'Equipment archived',
      data: { equipment },
    });
  },
);

export const vendorEquipmentAvailabilityController = asyncHandler(
  async (req: Request, res: Response) => {
    const { startDate, endDate, quantity } = req.query as unknown as {
      startDate: string;
      endDate: string;
      quantity: number;
    };

    const data = await getVendorScopedEquipmentAvailability({
      vendorId: req.vendor!._id.toString(),
      vendorTimezone: req.vendor!.timezone || 'Asia/Kolkata',
      equipmentId: req.params.id,
      startDate,
      endDate,
      quantity,
    });

    res.status(200).json({
      success: true,
      message: 'Vendor equipment availability computed',
      data,
    });
  },
);

export const listVendorPackagesController = asyncHandler(async (req: Request, res: Response) => {
  const result = await listVendorPackages(
    req.vendor!,
    req.query as unknown as Parameters<typeof listVendorPackages>[1],
  );
  res.status(200).json({
    success: true,
    message: 'Vendor event packages retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const createVendorPackageController = asyncHandler(async (req: Request, res: Response) => {
  const pkg = await createVendorPackage(req.vendor!, req.body, buildMeta(req));
  res.status(201).json({
    success: true,
    message: 'Event package created',
    data: { package: pkg },
  });
});

export const updateVendorPackageController = asyncHandler(async (req: Request, res: Response) => {
  const pkg = await updateVendorPackage(req.vendor!, req.params.id, req.body, buildMeta(req));
  res.status(200).json({
    success: true,
    message: 'Event package updated',
    data: { package: pkg },
  });
});

export const archiveVendorPackageController = asyncHandler(async (req: Request, res: Response) => {
  const pkg = await archiveVendorPackage(req.vendor!, req.params.id, buildMeta(req));
  res.status(200).json({
    success: true,
    message: 'Event package archived',
    data: { package: pkg },
  });
});

export const vendorPackageAvailabilityController = asyncHandler(
  async (req: Request, res: Response) => {
    const { startDate, endDate, quantity } = req.query as unknown as {
      startDate: string;
      endDate: string;
      quantity: number;
    };

    const data = await getVendorPackageAvailability(req.vendor!, req.params.id, {
      startDate,
      endDate,
      quantity,
    });

    res.status(200).json({
      success: true,
      message: 'Package availability preview computed',
      data,
    });
  },
);

export const vendorCalendarController = asyncHandler(async (req: Request, res: Response) => {
  const data = await getVendorInventoryCalendar(
    req.vendor!,
    req.query as {
      month?: string;
      startDate?: string;
      endDate?: string;
      equipmentId?: string;
    },
  );
  res.status(200).json({
    success: true,
    message: 'Vendor inventory calendar retrieved',
    data,
  });
});

export const uploadVendorMediaController = asyncHandler(async (req: Request, res: Response) => {
  const asset = await uploadVendorMarketplaceMedia(req.vendor!, req.file);
  res.status(201).json({
    success: true,
    message: 'Image uploaded successfully',
    data: asset,
  });
});

export const getVendorKycController = asyncHandler(async (req: Request, res: Response) => {
  const kyc = await getVendorKycSummary(req.vendor!);
  res.status(200).json({
    success: true,
    message: 'Vendor KYC status retrieved',
    data: kyc,
  });
});

export const submitVendorKycDetailsController = asyncHandler(
  async (req: Request, res: Response) => {
    const kyc = await submitVendorKycDetails(req.vendor!, req.body, buildMeta(req));
    res.status(200).json({
      success: true,
      message: 'KYC registration & bank details saved securely',
      data: kyc,
    });
  },
);

export const uploadVendorKycDocumentController = asyncHandler(
  async (req: Request, res: Response) => {
    const kyc = await uploadVendorKycDoc(req.vendor!, req.body.docType, req.file, buildMeta(req));
    res.status(201).json({
      success: true,
      message: 'KYC document uploaded privately',
      data: kyc,
    });
  },
);

export const getVendorKycSignedUrlController = asyncHandler(async (req: Request, res: Response) => {
  const data = await getVendorKycDocSignedUrl(req.vendor!, req.params.docId, buildMeta(req));
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Short-lived signed KYC URL issued',
    data,
  });
});

export const listVendorBookingsController = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as { status: string; page: number; limit: number };
  const result = await listVendorBookings({
    vendorId: req.vendor!._id.toString(),
    status: query.status,
    page: query.page,
    limit: query.limit,
  });

  res.status(200).json({
    success: true,
    message: 'Vendor bookings retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getVendorBookingDetailController = asyncHandler(
  async (req: Request, res: Response) => {
    const booking = await getScopedBookingDetail({
      bookingId: req.params.id,
      actorUserId: req.auth!.userId,
      actorRole: 'VENDOR',
      actorVendorId: req.vendor!._id.toString(),
    });

    res.status(200).json({
      success: true,
      message: 'Vendor booking details retrieved',
      data: { booking },
    });
  },
);

export const decideVendorBookingController = asyncHandler(async (req: Request, res: Response) => {
  const booking = await decideVendorBooking({
    vendorId: req.vendor!._id.toString(),
    vendorUserId: req.auth!.userId,
    bookingId: req.params.id,
    decision: req.body.decision,
    reason: req.body.reason,
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: `Booking ${req.body.decision.toLowerCase()} successfully`,
    data: { booking },
  });
});

export const updateVendorBookingStatusController = asyncHandler(
  async (req: Request, res: Response) => {
    const booking = await updateVendorBookingFulfillment({
      vendorId: req.vendor!._id.toString(),
      vendorUserId: req.auth!.userId,
      bookingId: req.params.id,
      nextStatus: req.body.nextStatus,
      note: req.body.note,
      requestId: req.requestId,
    });

    res.status(200).json({
      success: true,
      message: 'Booking fulfillment status updated',
      data: { booking },
    });
  },
);

export const listVendorQuotationsController = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as { status: string; page: number; limit: number };
  const result = await listVendorQuotations({
    vendorId: req.vendor!._id,
    status: query.status,
    page: query.page,
    limit: query.limit,
  });

  res.status(200).json({
    success: true,
    message: 'Vendor quotations retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getVendorQuotationDetailController = asyncHandler(
  async (req: Request, res: Response) => {
    const quotation = await getScopedQuotationDetail({
      quotationId: req.params.id,
      actorUserId: req.auth!.userId,
      actorRole: 'VENDOR',
      actorVendorId: req.vendor!._id.toString(),
    });

    res.status(200).json({
      success: true,
      message: 'Vendor quotation retrieved',
      data: { quotation },
    });
  },
);

export const respondVendorQuotationController = asyncHandler(
  async (req: Request, res: Response) => {
    const quotation = await respondVendorQuotation({
      quotationId: req.params.id,
      vendorId: req.vendor!._id,
      vendorUserId: req.auth!.userId,
      action: req.body.action,
      items: req.body.items,
      discountPaise: req.body.discountPaise,
      validHours: req.body.validHours,
      vendorResponseNotes: req.body.vendorResponseNotes,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message:
        req.body.action === 'DECLINE'
          ? 'Quotation declined'
          : 'Quotation response issued with authoritative pricing',
      data: { quotation },
    });
  },
);
