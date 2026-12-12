import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticateJwt, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validateRequest';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createCustomerInventoryHold,
  getCustomerInventoryHold,
  releaseCustomerInventoryHold,
} from './hold.service';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const createHoldBodySchema = z
  .object({
    vendorId: z.string().regex(objectIdRegex, 'Invalid vendorId'),
    eventStartDate: z.string().regex(isoDateRegex, 'eventStartDate must be YYYY-MM-DD'),
    eventEndDate: z.string().regex(isoDateRegex, 'eventEndDate must be YYYY-MM-DD'),
    items: z
      .array(
        z
          .object({
            itemType: z.enum(['EQUIPMENT', 'PACKAGE']),
            sourceId: z.string().regex(objectIdRegex, 'Invalid sourceId'),
            quantity: z.coerce.number().int().min(1).max(100000),
          })
          .strict(),
      )
      .min(1, 'At least one item is required')
      .max(50),
  })
  .strict();

const holdIdParamsSchema = z
  .object({
    holdId: z.string().regex(objectIdRegex, 'Invalid holdId'),
  })
  .strict();

export const holdRouter = Router();

holdRouter.use(authenticateJwt, authorizeRoles('CUSTOMER'));

/**
 * @openapi
 * /holds:
 *   post:
 *     summary: Atomically create a temporary customer inventory reservation hold
 *     tags: [Inventory Holds]
 *     security:
 *       - bearerAuth: []
 */
holdRouter.post(
  '/',
  validateRequest({ body: createHoldBodySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const hold = await createCustomerInventoryHold({
      customerId: req.auth!.userId,
      vendorId: req.body.vendorId,
      eventStartDate: req.body.eventStartDate,
      eventEndDate: req.body.eventEndDate,
      items: req.body.items,
      requestId: req.requestId,
    });

    res.status(201).json({
      success: true,
      message: 'Temporary inventory hold created',
      data: { hold },
    });
  }),
);

holdRouter.get(
  '/:holdId',
  validateRequest({ params: holdIdParamsSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const hold = await getCustomerInventoryHold(req.params.holdId, req.auth!.userId);
    res.status(200).json({
      success: true,
      message: 'Inventory hold retrieved',
      data: { hold },
    });
  }),
);

holdRouter.delete(
  '/:holdId',
  validateRequest({ params: holdIdParamsSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await releaseCustomerInventoryHold({
      holdId: req.params.holdId,
      customerId: req.auth!.userId,
      requestId: req.requestId,
    });
    res.status(200).json({
      success: true,
      message: result.alreadyReleased
        ? 'Inventory hold already released'
        : 'Inventory hold released',
      data: { hold: result },
    });
  }),
);
