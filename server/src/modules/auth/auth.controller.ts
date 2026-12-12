import { Request, Response } from 'express';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  getAuthenticatedProfile,
  loginAccount,
  logoutAccount,
  registerAccount,
  rotateRefreshToken,
} from './auth.service';
import { LoginInput, RegisterInput } from './auth.validation';

export const REFRESH_COOKIE_NAME = 'tentkart_refresh_token';
export const CSRF_COOKIE_NAME = 'csrf_token';

function setAuthCookies(res: Response, rawRefreshToken: string, csrfToken: string): void {
  const isProd = env.NODE_ENV === 'production';
  const maxAgeMs = env.REFRESH_TOKEN_TTL_DAYS * 86_400_000;

  res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: maxAgeMs,
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'strict',
    path: '/',
    maxAge: maxAgeMs,
  });
}

function clearAuthCookies(res: Response): void {
  const isProd = env.NODE_ENV === 'production';
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict',
    path: '/api/v1/auth',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'strict',
    path: '/',
  });
}

function buildMeta(req: Request) {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.requestId,
  };
}

export const registerController = asyncHandler(async (req: Request, res: Response) => {
  const input = req.body as RegisterInput;
  const session = await registerAccount(input, buildMeta(req));

  setAuthCookies(res, session.rawRefreshToken, session.csrfToken);

  res.status(201).json({
    success: true,
    message: 'Registration successful',
    data: {
      accessToken: session.accessToken,
      user: session.user,
      vendor: session.vendor,
    },
  });
});

export const loginController = asyncHandler(async (req: Request, res: Response) => {
  const input = req.body as LoginInput;
  const session = await loginAccount(input, buildMeta(req));

  setAuthCookies(res, session.rawRefreshToken, session.csrfToken);

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      accessToken: session.accessToken,
      user: session.user,
      vendor: session.vendor,
    },
  });
});

export const refreshController = asyncHandler(async (req: Request, res: Response) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  if (!rawRefreshToken) {
    throw new UnauthorizedError('Refresh token cookie is missing', 'MISSING_REFRESH_TOKEN');
  }

  const result = await rotateRefreshToken(rawRefreshToken, buildMeta(req));

  if (result.status === 'REUSED') {
    clearAuthCookies(res);
    throw new UnauthorizedError(
      'Refresh token reuse detected. All sessions in this family have been revoked.',
      'REFRESH_TOKEN_REUSED',
    );
  }
  if (result.status === 'EXPIRED') {
    clearAuthCookies(res);
    throw new UnauthorizedError(
      'Refresh session expired. Please sign in again.',
      'REFRESH_TOKEN_EXPIRED',
    );
  }
  if (result.status === 'INVALID') {
    clearAuthCookies(res);
    throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
  }

  setAuthCookies(res, result.session.rawRefreshToken, result.session.csrfToken);

  res.status(200).json({
    success: true,
    message: 'Session refreshed',
    data: {
      accessToken: result.session.accessToken,
      user: result.session.user,
      vendor: result.session.vendor,
    },
  });
});

export const logoutController = asyncHandler(async (req: Request, res: Response) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  await logoutAccount(rawRefreshToken, req.auth?.userId, buildMeta(req));
  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
    data: null,
  });
});

export const meController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  const profile = await getAuthenticatedProfile(req.auth.userId);

  res.status(200).json({
    success: true,
    message: 'Authenticated user profile',
    data: profile,
  });
});
