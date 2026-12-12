import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { recordAuditLog } from '../modules/audit/audit.service';
import { UserModel, UserRole } from '../modules/users/user.model';
import { VendorDoc, VendorModel } from '../modules/vendors/vendor.model';
import { ForbiddenError, UnauthorizedError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  vendorId?: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        role: UserRole;
        email: string;
        fullName: string;
        vendorId?: string;
      };
      vendor?: VendorDoc;
    }
  }
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const authenticateJwt = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError(
        'Missing or malformed authorization header',
        'MISSING_ACCESS_TOKEN',
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('Access token is required', 'MISSING_ACCESS_TOKEN');
    }

    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError('Access token expired', 'ACCESS_TOKEN_EXPIRED');
      }
      throw new UnauthorizedError('Invalid access token', 'INVALID_ACCESS_TOKEN');
    }

    const user = await UserModel.findById(decoded.sub);
    if (!user) {
      throw new UnauthorizedError('Authenticated user account not found', 'INVALID_ACCESS_TOKEN');
    }

    if (!user.isActive) {
      throw new ForbiddenError('Account has been suspended', 'ACCOUNT_SUSPENDED');
    }

    req.auth = {
      userId: user._id.toString(),
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      vendorId: decoded.vendorId,
    };

    next();
  },
);

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
    }

    if (!allowedRoles.includes(req.auth.role)) {
      await recordAuditLog({
        actorId: req.auth.userId,
        actorRole: req.auth.role,
        action: 'SECURITY_RBAC_DENIED',
        entityType: 'Route',
        entityId: req.originalUrl,
        metadata: {
          method: req.method,
          requiredRoles: allowedRoles,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        requestId: req.requestId,
      });

      throw new ForbiddenError(
        'You do not have permission to access this resource',
        'FORBIDDEN_ROLE',
      );
    }

    next();
  });
}

/**
 * Resolves the authenticated vendor exclusively from DB via req.auth.userId.
 * Never trusts frontend-supplied vendorId; rejects any mismatched :vendorId path param or body/query spoof.
 */
export const enforceVendorOwnership = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth || req.auth.role !== 'VENDOR') {
      throw new ForbiddenError('Vendor role required', 'FORBIDDEN_ROLE');
    }

    const vendor = await VendorModel.findOne({ userId: req.auth.userId });
    if (!vendor) {
      throw new ForbiddenError(
        'Vendor profile not registered for this account',
        'VENDOR_NOT_FOUND',
      );
    }

    if (!vendor.isActive) {
      throw new ForbiddenError('Vendor account is suspended', 'VENDOR_SUSPENDED');
    }

    const ownVendorId = vendor._id.toString();
    const targetParamVendorId = req.params.vendorId;
    if (targetParamVendorId && targetParamVendorId !== ownVendorId) {
      await recordAuditLog({
        actorId: req.auth.userId,
        actorRole: req.auth.role,
        action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
        entityType: 'Vendor',
        entityId: targetParamVendorId,
        metadata: {
          ownVendorId,
          path: req.originalUrl,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        requestId: req.requestId,
      });

      throw new ForbiddenError(
        'Cross-vendor tenant access denied',
        'VENDOR_TENANT_ISOLATION_VIOLATION',
      );
    }

    // Strip any client-supplied vendorId spoofing in body/query
    if (req.body && typeof req.body === 'object' && 'vendorId' in req.body) {
      if (req.body.vendorId && String(req.body.vendorId) !== ownVendorId) {
        await recordAuditLog({
          actorId: req.auth.userId,
          actorRole: req.auth.role,
          action: 'SECURITY_CROSS_TENANT_ACCESS_ATTEMPT',
          entityType: 'Vendor',
          entityId: String(req.body.vendorId),
          metadata: { ownVendorId, vector: 'body.vendorId' },
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        throw new ForbiddenError(
          'Cross-vendor tenant access denied',
          'VENDOR_TENANT_ISOLATION_VIOLATION',
        );
      }
      delete req.body.vendorId;
    }

    req.vendor = vendor;
    req.auth.vendorId = ownVendorId;
    next();
  },
);

/**
 * Enforces Origin/Referer allowlist + Double-Submit CSRF token verification on cookie endpoints.
 */
export const csrfAndOriginGuard = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const allowedOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim());

    const originHeader = req.get('origin');
    const refererHeader = req.get('referer');

    if (originHeader && !allowedOrigins.includes(originHeader)) {
      await recordAuditLog({
        actorRole: req.auth?.role || 'ANONYMOUS',
        action: 'SECURITY_CSRF_FAILED',
        entityType: 'Auth',
        metadata: { reason: 'ORIGIN_MISMATCH', origin: originHeader, path: req.originalUrl },
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      throw new ForbiddenError('Request origin not allowed', 'CSRF_ORIGIN_REJECTED');
    }

    if (!originHeader && refererHeader) {
      let refererOrigin = '';
      try {
        refererOrigin = new URL(refererHeader).origin;
      } catch {
        refererOrigin = '';
      }
      if (!refererOrigin || !allowedOrigins.includes(refererOrigin)) {
        await recordAuditLog({
          actorRole: req.auth?.role || 'ANONYMOUS',
          action: 'SECURITY_CSRF_FAILED',
          entityType: 'Auth',
          metadata: { reason: 'REFERER_MISMATCH', path: req.originalUrl },
          ipAddress: req.ip,
          requestId: req.requestId,
        });
        throw new ForbiddenError('Request referer origin not allowed', 'CSRF_ORIGIN_REJECTED');
      }
    }

    if (env.NODE_ENV === 'production' && !originHeader && !refererHeader) {
      throw new ForbiddenError(
        'Origin header required for cookie mutations',
        'CSRF_ORIGIN_REJECTED',
      );
    }

    const cookieCsrf = req.cookies?.csrf_token as string | undefined;
    const headerCsrf = req.get('x-csrf-token');

    if (!cookieCsrf || !headerCsrf || !constantTimeEquals(cookieCsrf, headerCsrf)) {
      await recordAuditLog({
        actorRole: req.auth?.role || 'ANONYMOUS',
        action: 'SECURITY_CSRF_FAILED',
        entityType: 'Auth',
        metadata: { reason: 'DOUBLE_SUBMIT_TOKEN_MISMATCH', path: req.originalUrl },
        ipAddress: req.ip,
        requestId: req.requestId,
      });
      throw new ForbiddenError('Invalid or missing CSRF token', 'CSRF_VALIDATION_FAILED');
    }

    next();
  },
);
