import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { validateRequest } from '../../middlewares/validateRequest';
import { asyncHandler } from '../../utils/asyncHandler';
import { getPublicEquipmentAvailability } from '../inventory/inventoryRead.service';

export const equipmentPublicRouter = Router();

const availabilityQuerySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD'),
  quantity: z.coerce.number().int().min(1).max(10000).default(1),
});

const equipmentIdParamSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid equipment identifier'),
});

/**
 * @openapi
 * /equipment/{id}/availability:
 *   get:
 *     summary: Read-only informational date-range availability check including setup/pickup buffers
 *     tags: [Equipment]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: startDate
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-12-20"
 *       - in: query
 *         name: endDate
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-12-22"
 *       - in: query
 *         name: quantity
 *         schema:
 *           type: integer
 *           default: 1
 *     responses:
 *       200:
 *         description: Informational availability breakdown
 *       400:
 *         description: Invalid dates or query parameters
 *       404:
 *         description: Equipment or approved vendor not found
 */
equipmentPublicRouter.get(
  '/:id/availability',
  validateRequest({ params: equipmentIdParamSchema, query: availabilityQuerySchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const { startDate, endDate, quantity } = req.query as unknown as {
      startDate: string;
      endDate: string;
      quantity: number;
    };

    const report = await getPublicEquipmentAvailability({
      equipmentId: req.params.id,
      startDate,
      endDate,
      quantity,
    });

    res.status(200).json({
      success: true,
      message: 'Equipment availability computed',
      data: report,
    });
  }),
);
