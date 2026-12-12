import { Request, Response, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { MAX_UPLOAD_BYTES } from '../../config/cloudinary';
import {
  authenticateJwt,
  authorizeRoles,
  enforceVendorOwnership,
} from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validateRequest';
import {
  archiveVendorEquipmentController,
  archiveVendorPackageController,
  createVendorEquipmentController,
  createVendorPackageController,
  decideVendorBookingController,
  getVendorBookingDetailController,
  getVendorEquipmentController,
  getVendorKycController,
  getVendorKycSignedUrlController,
  getVendorQuotationDetailController,
  listVendorBookingsController,
  listVendorEquipmentController,
  listVendorPackagesController,
  listVendorQuotationsController,
  respondVendorQuotationController,
  submitVendorKycDetailsController,
  updateVendorBookingStatusController,
  updateVendorEquipmentController,
  updateVendorPackageController,
  updateVendorProfileController,
  uploadVendorKycDocumentController,
  uploadVendorMediaController,
  vendorCalendarController,
  vendorDashboardController,
  vendorEquipmentAvailabilityController,
  vendorPackageAvailabilityController,
} from './vendorPortal.controller';
import {
  availabilityQuerySchema,
  docIdParamSchema,
  equipmentCreateBodySchema,
  equipmentListQuerySchema,
  equipmentUpdateBodySchema,
  idParamSchema,
  packageCreateBodySchema,
  packageListQuerySchema,
  packageUpdateBodySchema,
  submitKycDetailsBodySchema,
  updateVendorProfileBodySchema,
  uploadKycDocBodySchema,
  vendorBookingDecisionBodySchema,
  vendorBookingListQuerySchema,
  vendorBookingStatusBodySchema,
  vendorCalendarQuerySchema,
  vendorQuotationListQuerySchema,
  vendorRespondQuotationBodySchema,
} from './vendorPortal.validation';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

export const vendorPortalRouter = Router();

vendorPortalRouter.use(authenticateJwt, authorizeRoles('VENDOR'), enforceVendorOwnership);

/**
 * @openapi
 * /vendor/dashboard:
 *   get:
 *     summary: Get database-backed vendor dashboard summary counts, KYC status & low-stock warnings
 *     tags: [Vendor Portal]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Vendor dashboard summary
 */
vendorPortalRouter.get('/dashboard', vendorDashboardController);

// Preserved Phase 2 Tenant Isolation Routes
vendorPortalRouter.get('/profile', (req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Authenticated vendor profile',
    data: {
      vendor: req.vendor!.toJSON(),
    },
  });
});

vendorPortalRouter.get(
  '/tenants/:vendorId/profile',
  validateRequest({
    params: z.object({
      vendorId: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid vendor ID'),
    }),
  }),
  enforceVendorOwnership,
  (req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      message: 'Tenant-verified vendor profile',
      data: {
        vendor: req.vendor!.toJSON(),
      },
    });
  },
);

/**
 * @openapi
 * /vendor/profile:
 *   patch:
 *     summary: Update authenticated vendor business profile, service radius, timezone & pricing defaults
 *     tags: [Vendor Portal]
 *     security:
 *       - bearerAuth: []
 */
vendorPortalRouter.patch(
  '/profile',
  validateRequest({ body: updateVendorProfileBodySchema }),
  updateVendorProfileController,
);

// Equipment Catalogue CRUD + Availability
vendorPortalRouter.get(
  '/equipment',
  validateRequest({ query: equipmentListQuerySchema }),
  listVendorEquipmentController,
);
vendorPortalRouter.post(
  '/equipment',
  validateRequest({ body: equipmentCreateBodySchema }),
  createVendorEquipmentController,
);
vendorPortalRouter.get(
  '/equipment/:id',
  validateRequest({ params: idParamSchema }),
  getVendorEquipmentController,
);
vendorPortalRouter.patch(
  '/equipment/:id',
  validateRequest({ params: idParamSchema, body: equipmentUpdateBodySchema }),
  updateVendorEquipmentController,
);
vendorPortalRouter.delete(
  '/equipment/:id',
  validateRequest({ params: idParamSchema }),
  archiveVendorEquipmentController,
);
vendorPortalRouter.get(
  '/equipment/:id/availability',
  validateRequest({ params: idParamSchema, query: availabilityQuerySchema }),
  vendorEquipmentAvailabilityController,
);

// Event Packages CRUD + Availability Preview
vendorPortalRouter.get(
  '/packages',
  validateRequest({ query: packageListQuerySchema }),
  listVendorPackagesController,
);
vendorPortalRouter.post(
  '/packages',
  validateRequest({ body: packageCreateBodySchema }),
  createVendorPackageController,
);
vendorPortalRouter.patch(
  '/packages/:id',
  validateRequest({ params: idParamSchema, body: packageUpdateBodySchema }),
  updateVendorPackageController,
);
vendorPortalRouter.delete(
  '/packages/:id',
  validateRequest({ params: idParamSchema }),
  archiveVendorPackageController,
);
vendorPortalRouter.get(
  '/packages/:id/availability',
  validateRequest({ params: idParamSchema, query: availabilityQuerySchema }),
  vendorPackageAvailabilityController,
);

// Visual Inventory Calendar
vendorPortalRouter.get(
  '/calendar',
  validateRequest({ query: vendorCalendarQuerySchema }),
  vendorCalendarController,
);

// Public Marketplace Media Upload
vendorPortalRouter.post('/media/upload', upload.single('file'), uploadVendorMediaController);

// Private KYC Details, Authenticated Upload & 60s Signed Access
vendorPortalRouter.get('/kyc', getVendorKycController);
vendorPortalRouter.put(
  '/kyc/details',
  validateRequest({ body: submitKycDetailsBodySchema }),
  submitVendorKycDetailsController,
);
vendorPortalRouter.post(
  '/kyc/documents',
  upload.single('file'),
  validateRequest({ body: uploadKycDocBodySchema }),
  uploadVendorKycDocumentController,
);
vendorPortalRouter.get(
  '/kyc/documents/:docId/signed-url',
  validateRequest({ params: docIdParamSchema }),
  getVendorKycSignedUrlController,
);

// Vendor Bookings & Fulfillment
vendorPortalRouter.get(
  '/bookings',
  validateRequest({ query: vendorBookingListQuerySchema }),
  listVendorBookingsController,
);
vendorPortalRouter.get(
  '/bookings/:id',
  validateRequest({ params: idParamSchema }),
  getVendorBookingDetailController,
);
vendorPortalRouter.post(
  '/bookings/:id/decision',
  validateRequest({ params: idParamSchema, body: vendorBookingDecisionBodySchema }),
  decideVendorBookingController,
);
vendorPortalRouter.patch(
  '/bookings/:id/status',
  validateRequest({ params: idParamSchema, body: vendorBookingStatusBodySchema }),
  updateVendorBookingStatusController,
);

// Vendor Quotations
vendorPortalRouter.get(
  '/quotations',
  validateRequest({ query: vendorQuotationListQuerySchema }),
  listVendorQuotationsController,
);
vendorPortalRouter.get(
  '/quotations/:id',
  validateRequest({ params: idParamSchema }),
  getVendorQuotationDetailController,
);
vendorPortalRouter.post(
  '/quotations/:id/respond',
  validateRequest({ params: idParamSchema, body: vendorRespondQuotationBodySchema }),
  respondVendorQuotationController,
);
