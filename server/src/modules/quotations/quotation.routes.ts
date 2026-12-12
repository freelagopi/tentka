import { Router } from 'express';
import { authenticateJwt, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateRequest } from '../../middlewares/validateRequest';
import {
  acceptMyQuotationController,
  createQuotationController,
  getQuotationDetailController,
  listMyQuotationsController,
  rejectMyQuotationController,
} from './quotation.controller';
import {
  acceptQuotationBodySchema,
  createQuotationBodySchema,
  quotationIdParamSchema,
  quotationListQuerySchema,
  rejectQuotationBodySchema,
} from './quotation.validation';

export const quotationRouter = Router();

quotationRouter.use(authenticateJwt);

quotationRouter.post(
  '/',
  authorizeRoles('CUSTOMER'),
  validateRequest({ body: createQuotationBodySchema }),
  createQuotationController,
);

quotationRouter.get(
  '/my',
  authorizeRoles('CUSTOMER'),
  validateRequest({ query: quotationListQuerySchema }),
  listMyQuotationsController,
);

quotationRouter.get(
  '/:id',
  authorizeRoles('CUSTOMER', 'VENDOR', 'SUPER_ADMIN'),
  validateRequest({ params: quotationIdParamSchema }),
  getQuotationDetailController,
);

quotationRouter.post(
  '/:id/reject',
  authorizeRoles('CUSTOMER'),
  validateRequest({ params: quotationIdParamSchema, body: rejectQuotationBodySchema }),
  rejectMyQuotationController,
);

quotationRouter.post(
  '/:id/accept',
  authorizeRoles('CUSTOMER'),
  validateRequest({ params: quotationIdParamSchema, body: acceptQuotationBodySchema }),
  acceptMyQuotationController,
);
