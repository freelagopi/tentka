import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticateJwt, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validateRequest';
import { asyncHandler } from '../../utils/asyncHandler';
import { listAuditLogs } from '../audit/audit.service';

export const adminSecurityRouter = Router();

adminSecurityRouter.use(authenticateJwt, authorizeRoles('SUPER_ADMIN'));

/**
 * @openapi
 * /admin/security/audit-logs:
 *   get:
 *     summary: Super Admin view of security and authentication audit logs
 *     tags: [Admin Security]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Paginated audit log records
 *       403:
 *         description: SUPER_ADMIN role required
 */
adminSecurityRouter.get(
  '/audit-logs',
  validateRequest({
    query: z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      action: z.string().optional(),
    }),
  }),
  asyncHandler(async (req: Request, res: Response) => {
    const { page, limit, action } = req.query as unknown as {
      page: number;
      limit: number;
      action?: string;
    };

    const result = await listAuditLogs({ page, limit, action });

    res.status(200).json({
      success: true,
      message: 'Security audit logs retrieved',
      data: result.items,
      meta: result.meta,
    });
  }),
);
