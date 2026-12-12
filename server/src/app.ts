import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env, isSwaggerDocsEnabled } from './config/env';
import { swaggerSpec } from './config/swagger';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { publicRateLimiter } from './middlewares/rateLimiter';
import { requestContext } from './middlewares/requestContext';
import { sanitizeInput } from './middlewares/sanitizeInput';
import { ForbiddenError } from './utils/AppError';
import { adminRouter } from './modules/admin/admin.routes';
import { adminSecurityRouter } from './modules/admin/adminSecurity.routes';
import { authRouter } from './modules/auth/auth.routes';
import { bookingRouter } from './modules/bookings/booking.routes';
import { categoryRouter } from './modules/categories/category.routes';
import { discoveryRouter } from './modules/discovery/discovery.routes';
import { equipmentPublicRouter } from './modules/equipment/equipment.routes';
import { healthRouter } from './modules/health/health.routes';
import { holdRouter } from './modules/inventory/hold.routes';
import { quotationRouter } from './modules/quotations/quotation.routes';
import { userRouter } from './modules/users/user.routes';
import { vendorPortalRouter } from './modules/vendors/vendorPortal.routes';
import { vendorStorefrontRouter } from './modules/vendors/vendorStorefront.routes';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestContext);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );

  const allowedOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new ForbiddenError(`Origin ${origin} not allowed`, 'CSRF_ORIGIN_REJECTED'));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser(env.COOKIE_SECRET));
  app.use(sanitizeInput);
  app.use(publicRateLimiter);

  // Protect Swagger API docs in production and gate on staging
  if (isSwaggerDocsEnabled(env)) {
    app.get('/api/docs.json', (_req, res) => {
      res.json(swaggerSpec);
    });
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  }

  // Prevent intermediate proxies/browsers from caching auth tokens or cookies
  app.use('/api/v1/auth', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Versioned API routes
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', userRouter);
  app.use('/api/v1/categories', categoryRouter);
  app.use('/api/v1/discovery', discoveryRouter);
  app.use('/api/v1/vendors', vendorStorefrontRouter);
  app.use('/api/v1/equipment', equipmentPublicRouter);
  app.use('/api/v1/holds', holdRouter);
  app.use('/api/v1/bookings', bookingRouter);
  app.use('/api/v1/quotations', quotationRouter);
  app.use('/api/v1/vendor', vendorPortalRouter);
  app.use('/api/v1/admin/security', adminSecurityRouter);
  app.use('/api/v1/admin', adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
