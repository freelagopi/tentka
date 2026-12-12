import { Router } from 'express';
import { authenticateJwt, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validateRequest';
import {
  addAddressController,
  deleteAddressController,
  updateProfileController,
} from './user.controller';
import {
  addAddressBodySchema,
  addressIdParamSchema,
  updateProfileBodySchema,
} from './user.validation';

export const userRouter = Router();

userRouter.use(authenticateJwt);

/**
 * @openapi
 * /users/me:
 *   patch:
 *     summary: Update authenticated user's profile or change password
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Updated profile
 */
userRouter.patch(
  '/me',
  validateRequest({ body: updateProfileBodySchema }),
  updateProfileController,
);

/**
 * @openapi
 * /users/me/addresses:
 *   post:
 *     summary: Save a customer venue address
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Saved address list
 */
userRouter.post(
  '/me/addresses',
  authorizeRoles('CUSTOMER'),
  validateRequest({ body: addAddressBodySchema }),
  addAddressController,
);

/**
 * @openapi
 * /users/me/addresses/{addressId}:
 *   delete:
 *     summary: Delete an owned customer address
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Updated address list
 */
userRouter.delete(
  '/me/addresses/:addressId',
  authorizeRoles('CUSTOMER'),
  validateRequest({ params: addressIdParamSchema }),
  deleteAddressController,
);
