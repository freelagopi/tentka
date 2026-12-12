import { Request, Response, Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { CategoryModel } from './category.model';

export const categoryRouter = Router();

/**
 * @openapi
 * /categories:
 *   get:
 *     summary: List active equipment categories ordered by displayOrder
 *     tags: [Categories]
 *     responses:
 *       200:
 *         description: Active equipment categories
 */
categoryRouter.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const categories = await CategoryModel.find({ isActive: true })
      .sort({ displayOrder: 1, name: 1 })
      .select('name slug description iconName image displayOrder')
      .lean();

    res.status(200).json({
      success: true,
      message: 'Categories retrieved',
      data: categories,
    });
  }),
);
