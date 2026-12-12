import { Router } from 'express';
import { authenticateJwt, csrfAndOriginGuard } from '../../middlewares/auth.middleware';
import { authRateLimiter } from '../../middlewares/rateLimiter';
import { validateRequest } from '../../middlewares/validateRequest';
import {
  loginController,
  logoutController,
  meController,
  refreshController,
  registerController,
} from './auth.controller';
import { loginBodySchema, registerBodySchema } from './auth.validation';

export const authRouter = Router();

/**
 * @openapi
 * /auth/register:
 *   post:
 *     summary: Register a new Customer or Vendor account (SUPER_ADMIN blocked)
 *     tags: [Auth]
 *     responses:
 *       201:
 *         description: Registered successfully with access JWT and HttpOnly refresh cookie
 *       400:
 *         description: Validation error or disallowed role
 *       409:
 *         description: Duplicate email or phone
 */
authRouter.post(
  '/register',
  authRateLimiter,
  validateRequest({ body: registerBodySchema }),
  registerController,
);

/**
 * @openapi
 * /auth/login:
 *   post:
 *     summary: Login using email or 10-digit Indian mobile number and password
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Authenticated with access JWT and HttpOnly refresh cookie
 *       401:
 *         description: Invalid credentials
 *       403:
 *         description: Account suspended
 */
authRouter.post(
  '/login',
  authRateLimiter,
  validateRequest({ body: loginBodySchema }),
  loginController,
);

/**
 * @openapi
 * /auth/refresh:
 *   post:
 *     summary: Rotate refresh token with CSRF double-submit verification and token reuse detection
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: New access JWT and rotated refresh cookie issued
 *       401:
 *         description: Expired, invalid, or reused refresh token
 *       403:
 *         description: CSRF or origin validation failure
 */
authRouter.post('/refresh', csrfAndOriginGuard, refreshController);

/**
 * @openapi
 * /auth/logout:
 *   post:
 *     summary: Revoke active refresh session family and clear authentication cookies
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Logged out cleanly
 */
authRouter.post('/logout', csrfAndOriginGuard, logoutController);

/**
 * @openapi
 * /auth/me:
 *   get:
 *     summary: Get authenticated user and vendor ownership profile
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authenticated profile
 *       401:
 *         description: Missing or invalid access token
 */
authRouter.get('/me', authenticateJwt, meController);
