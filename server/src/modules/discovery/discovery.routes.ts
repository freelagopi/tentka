import { Router } from 'express';
import { validateRequest } from '../../middlewares/validateRequest';
import { featuredDiscoveryController, nearbyDiscoveryController } from './discovery.controller';
import { featuredDiscoveryQuerySchema, nearbyDiscoveryQuerySchema } from './discovery.validation';

export const discoveryRouter = Router();

/**
 * @openapi
 * /discovery/nearby:
 *   get:
 *     summary: Discover approved tent house vendors within serviceable delivery radius with filters and pagination
 *     tags: [Discovery]
 *     responses:
 *       200:
 *         description: Paginated list of approved vendors matching filters
 *       400:
 *         description: Invalid query or date range parameters
 */
discoveryRouter.get(
  '/nearby',
  validateRequest({ query: nearbyDiscoveryQuerySchema }),
  nearbyDiscoveryController,
);

/**
 * @openapi
 * /discovery/featured:
 *   get:
 *     summary: Featured equipment and event packages from approved vendors
 *     tags: [Discovery]
 *     responses:
 *       200:
 *         description: Featured items and packages
 */
discoveryRouter.get(
  '/featured',
  validateRequest({ query: featuredDiscoveryQuerySchema }),
  featuredDiscoveryController,
);
