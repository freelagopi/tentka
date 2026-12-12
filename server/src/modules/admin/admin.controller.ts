import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { getScopedBookingDetail, listAdminBookings } from '../bookings/booking.service';
import {
  AdminActorMeta,
  createAdminCategory,
  decideVendorApproval,
  decideVendorKyc,
  deleteAdminCategory,
  getAdminAnalyticsOverview,
  getAdminCustomerDetail,
  getAdminPlatformConfig,
  getAdminVendorDetail,
  getAdminVendorKycSignedUrl,
  listAdminCategories,
  listAdminCustomers,
  listAdminKycSubmissions,
  listAdminVendors,
  listAuditLogs,
  updateAdminCategory,
  updateAdminPlatformConfig,
  updateCustomerAccountStatus,
  updateVendorCommissionOverride,
} from './admin.service';

function buildAdminMeta(req: Request): AdminActorMeta {
  return {
    adminUserId: req.auth!.userId,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.requestId,
  };
}

export const getAdminAnalyticsController = asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate } = req.query as { startDate?: string; endDate?: string };
  const data = await getAdminAnalyticsOverview({ startDate, endDate });
  res.status(200).json({
    success: true,
    message: 'Super Admin analytics retrieved',
    data,
  });
});

export const listAdminVendorsController = asyncHandler(async (req: Request, res: Response) => {
  const result = await listAdminVendors(
    req.query as unknown as Parameters<typeof listAdminVendors>[0],
  );
  res.status(200).json({
    success: true,
    message: 'Admin vendor directory retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getAdminVendorDetailController = asyncHandler(async (req: Request, res: Response) => {
  const vendor = await getAdminVendorDetail(req.params.id);
  res.status(200).json({
    success: true,
    message: 'Admin vendor details retrieved',
    data: { vendor },
  });
});

export const decideVendorApprovalController = asyncHandler(async (req: Request, res: Response) => {
  const vendor = await decideVendorApproval(req.params.id, req.body, buildAdminMeta(req));
  res.status(200).json({
    success: true,
    message: `Vendor status updated to ${vendor.approvalStatus}`,
    data: { vendor },
  });
});

export const updateVendorCommissionController = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await updateVendorCommissionOverride(
      req.params.id,
      req.body,
      buildAdminMeta(req),
    );
    res.status(200).json({
      success: true,
      message: 'Vendor commission override updated',
      data: result,
    });
  },
);

export const listAdminKycController = asyncHandler(async (req: Request, res: Response) => {
  const result = await listAdminKycSubmissions(
    req.query as unknown as Parameters<typeof listAdminKycSubmissions>[0],
  );
  res.status(200).json({
    success: true,
    message: 'Admin KYC review queue retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getAdminKycSignedUrlController = asyncHandler(async (req: Request, res: Response) => {
  const result = await getAdminVendorKycSignedUrl(
    req.params.id,
    req.params.docId,
    buildAdminMeta(req),
  );
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    message: 'Short-lived KYC access URL issued',
    data: result,
  });
});

export const decideVendorKycController = asyncHandler(async (req: Request, res: Response) => {
  const result = await decideVendorKyc(req.params.id, req.body, buildAdminMeta(req));
  res.status(200).json({
    success: true,
    message: `Vendor KYC marked as ${result.kyc.verificationStatus}`,
    data: result,
  });
});

export const listAdminCustomersController = asyncHandler(async (req: Request, res: Response) => {
  const result = await listAdminCustomers(
    req.query as unknown as Parameters<typeof listAdminCustomers>[0],
  );
  res.status(200).json({
    success: true,
    message: 'Customer directory retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const getAdminCustomerDetailController = asyncHandler(
  async (req: Request, res: Response) => {
    const data = await getAdminCustomerDetail(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Customer details retrieved',
      data,
    });
  },
);

export const updateAdminCustomerStatusController = asyncHandler(
  async (req: Request, res: Response) => {
    const customer = await updateCustomerAccountStatus(
      req.params.id,
      req.body,
      buildAdminMeta(req),
    );
    res.status(200).json({
      success: true,
      message: `Customer account ${customer.isActive ? 'reactivated' : 'suspended'}`,
      data: { customer },
    });
  },
);

export const listAdminCategoriesController = asyncHandler(async (_req: Request, res: Response) => {
  const items = await listAdminCategories();
  res.status(200).json({
    success: true,
    message: 'Admin categories retrieved',
    data: items,
  });
});

export const createAdminCategoryController = asyncHandler(async (req: Request, res: Response) => {
  const category = await createAdminCategory(req.body, buildAdminMeta(req));
  res.status(201).json({
    success: true,
    message: 'Equipment category created',
    data: { category },
  });
});

export const updateAdminCategoryController = asyncHandler(async (req: Request, res: Response) => {
  const category = await updateAdminCategory(req.params.id, req.body, buildAdminMeta(req));
  res.status(200).json({
    success: true,
    message: 'Equipment category updated',
    data: { category },
  });
});

export const deleteAdminCategoryController = asyncHandler(async (req: Request, res: Response) => {
  const result = await deleteAdminCategory(req.params.id, buildAdminMeta(req));
  res.status(200).json({
    success: true,
    message: 'Equipment category deleted',
    data: result,
  });
});

export const getAdminConfigController = asyncHandler(async (_req: Request, res: Response) => {
  const data = await getAdminPlatformConfig();
  res.status(200).json({
    success: true,
    message: 'Platform configuration retrieved',
    data,
  });
});

export const updateAdminConfigController = asyncHandler(async (req: Request, res: Response) => {
  const config = await updateAdminPlatformConfig(req.body, buildAdminMeta(req));
  res.status(200).json({
    success: true,
    message: 'Platform configuration updated',
    data: { config },
  });
});

export const listAdminAuditLogsController = asyncHandler(async (req: Request, res: Response) => {
  const result = await listAuditLogs(req.query as unknown as Parameters<typeof listAuditLogs>[0]);
  res.status(200).json({
    success: true,
    message: 'Audit logs retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const listAdminBookingsController = asyncHandler(async (req: Request, res: Response) => {
  const result = await listAdminBookings(
    req.query as unknown as Parameters<typeof listAdminBookings>[0],
  );
  res.status(200).json({
    success: true,
    message: 'Admin booking oversight directory retrieved',
    data: result.items,
    statusSummary: result.statusSummary,
    meta: result.meta,
  });
});

export const getAdminBookingDetailController = asyncHandler(async (req: Request, res: Response) => {
  const booking = await getScopedBookingDetail({
    bookingId: req.params.id,
    actorUserId: req.auth!.userId,
    actorRole: 'SUPER_ADMIN',
  });

  res.status(200).json({
    success: true,
    message: 'Admin booking details retrieved',
    data: { booking },
  });
});
