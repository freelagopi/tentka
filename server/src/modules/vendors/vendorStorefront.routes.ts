import { Router } from 'express';
import { validateRequest } from '../../middlewares/validateRequest';
import { vendorStorefrontController } from '../discovery/discovery.controller';
import {
  vendorStorefrontParamSchema,
  vendorStorefrontQuerySchema,
} from '../discovery/discovery.validation';

export const vendorStorefrontRouter = Router();

/**
 * @openapi
 * /vendors/{slug}:
 *   get:
 *     summary: Public storefront profile, equipment catalogue, packages, and optional date-range availability
 *     tags: [Vendors]
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Approved vendor storefront data
 *       404:
 *         description: Vendor not found or not approved
 */
vendorStorefrontRouter.get(
  '/:slug',
  validateRequest({
    params: vendorStorefrontParamSchema,
    query: vendorStorefrontQuerySchema,
  }),
  vendorStorefrontController,
);
