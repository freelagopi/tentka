import { Router } from 'express';
import { authenticateJwt, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validateRequest';
import {
  createAdminCategoryController,
  decideVendorApprovalController,
  decideVendorKycController,
  deleteAdminCategoryController,
  getAdminAnalyticsController,
  getAdminBookingDetailController,
  getAdminConfigController,
  getAdminCustomerDetailController,
  getAdminKycSignedUrlController,
  getAdminVendorDetailController,
  listAdminAuditLogsController,
  listAdminBookingsController,
  listAdminCategoriesController,
  listAdminCustomersController,
  listAdminKycController,
  listAdminVendorsController,
  updateAdminCategoryController,
  updateAdminConfigController,
  updateAdminCustomerStatusController,
  updateVendorCommissionController,
} from './admin.controller';
import {
  adminAnalyticsQuerySchema,
  adminAuditLogsQuerySchema,
  adminBookingsQuerySchema,
  adminCreateCategoryBodySchema,
  adminCustomerStatusBodySchema,
  adminKycDecisionBodySchema,
  adminKycDocParamsSchema,
  adminListCustomersQuerySchema,
  adminListKycQuerySchema,
  adminListVendorsQuerySchema,
  adminUpdateCategoryBodySchema,
  adminUpdateConfigBodySchema,
  adminVendorApprovalBodySchema,
  adminVendorCommissionBodySchema,
  adminVendorIdParamSchema,
} from './admin.validation';

export const adminRouter = Router();

adminRouter.use(authenticateJwt, authorizeRoles('SUPER_ADMIN'));

/**
 * @openapi
 * /admin/analytics:
 *   get:
 *     summary: Super Admin dashboard analytics, registration trends, and recent actions
 *     tags: [Admin Governance]
 *     security:
 *       - bearerAuth: []
 */
adminRouter.get(
  '/analytics',
  validateRequest({ query: adminAnalyticsQuerySchema }),
  getAdminAnalyticsController,
);

// Vendor Directory, Approvals & Commission Overrides
adminRouter.get(
  '/vendors',
  validateRequest({ query: adminListVendorsQuerySchema }),
  listAdminVendorsController,
);
adminRouter.get(
  '/vendors/:id',
  validateRequest({ params: adminVendorIdParamSchema }),
  getAdminVendorDetailController,
);
adminRouter.patch(
  '/vendors/:id/approval',
  validateRequest({ params: adminVendorIdParamSchema, body: adminVendorApprovalBodySchema }),
  decideVendorApprovalController,
);
adminRouter.patch(
  '/vendors/:id/commission',
  validateRequest({ params: adminVendorIdParamSchema, body: adminVendorCommissionBodySchema }),
  updateVendorCommissionController,
);

// Private KYC Review Queue, 60s Signed Access & Decisions
adminRouter.get(
  '/kyc/submissions',
  validateRequest({ query: adminListKycQuerySchema }),
  listAdminKycController,
);
adminRouter.get(
  '/vendors/:id/kyc/:docId/signed-url',
  validateRequest({ params: adminKycDocParamsSchema }),
  getAdminKycSignedUrlController,
);
adminRouter.patch(
  '/vendors/:id/kyc/decision',
  validateRequest({ params: adminVendorIdParamSchema, body: adminKycDecisionBodySchema }),
  decideVendorKycController,
);

// Customer Governance
adminRouter.get(
  '/customers',
  validateRequest({ query: adminListCustomersQuerySchema }),
  listAdminCustomersController,
);
adminRouter.get(
  '/customers/:id',
  validateRequest({ params: adminVendorIdParamSchema }),
  getAdminCustomerDetailController,
);
adminRouter.patch(
  '/customers/:id/status',
  validateRequest({ params: adminVendorIdParamSchema, body: adminCustomerStatusBodySchema }),
  updateAdminCustomerStatusController,
);

// Dynamic Category Management
adminRouter.get('/categories', listAdminCategoriesController);
adminRouter.post(
  '/categories',
  validateRequest({ body: adminCreateCategoryBodySchema }),
  createAdminCategoryController,
);
adminRouter.patch(
  '/categories/:id',
  validateRequest({ params: adminVendorIdParamSchema, body: adminUpdateCategoryBodySchema }),
  updateAdminCategoryController,
);
adminRouter.delete(
  '/categories/:id',
  validateRequest({ params: adminVendorIdParamSchema }),
  deleteAdminCategoryController,
);

// Platform Configuration & Commissions
adminRouter.get('/config', getAdminConfigController);
adminRouter.patch(
  '/config',
  validateRequest({ body: adminUpdateConfigBodySchema }),
  updateAdminConfigController,
);

// Immutable Audit Log Explorer (append-only; no edit/delete endpoints exposed)
adminRouter.get(
  '/audit-logs',
  validateRequest({ query: adminAuditLogsQuerySchema }),
  listAdminAuditLogsController,
);

// Super Admin Read-Only Booking Oversight (Phase 6)
adminRouter.get(
  '/bookings',
  validateRequest({ query: adminBookingsQuerySchema }),
  listAdminBookingsController,
);
adminRouter.get(
  '/bookings/:id',
  validateRequest({ params: adminVendorIdParamSchema }),
  getAdminBookingDetailController,
);
