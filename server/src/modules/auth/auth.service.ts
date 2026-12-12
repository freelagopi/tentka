import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../utils/AppError';
import { runWithRetryTransaction } from '../../utils/transaction';
import { recordAuditLog } from '../audit/audit.service';
import { UserDoc, UserModel } from '../users/user.model';
import { VendorDoc, VendorModel } from '../vendors/vendor.model';
import { LoginInput, RegisterInput } from './auth.validation';

const BCRYPT_ROUNDS = 12;
const MAX_ACTIVE_SESSIONS = 10;

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

export interface AuthSessionResult {
  accessToken: string;
  rawRefreshToken: string;
  csrfToken: string;
  user: Record<string, unknown>;
  vendor: Record<string, unknown> | null;
}

function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateOpaqueToken(byteLength = 64): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

function generateSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'vendor'}-${suffix}`;
}

export function signAccessToken(payload: {
  sub: string;
  role: UserDoc['role'];
  vendorId?: string;
}): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

function buildRefreshExpiry(now = new Date()): Date {
  return new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
}

export async function registerAccount(
  input: RegisterInput,
  meta: RequestMeta,
): Promise<AuthSessionResult> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const rawRefreshToken = generateOpaqueToken(64);
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const familyId = generateOpaqueToken(16);
  const csrfToken = generateOpaqueToken(32);
  const now = new Date();

  const { user, vendor } = await runWithRetryTransaction(async (session) => {
    const existingEmail = await UserModel.findOne({ email: input.email }).session(session);
    if (existingEmail) {
      throw new ConflictError('An account with this email already exists', 'DUPLICATE_EMAIL');
    }

    const existingPhone = await UserModel.findOne({ phone: input.phone }).session(session);
    if (existingPhone) {
      throw new ConflictError(
        'An account with this phone number already exists',
        'DUPLICATE_PHONE',
      );
    }

    const [createdUser] = await UserModel.create(
      [
        {
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          passwordHash,
          role: input.role,
          isActive: true,
          isEmailVerified: false,
          refreshTokenSessions: [
            {
              familyId,
              tokenHash,
              expiresAt: buildRefreshExpiry(now),
              revokedAt: null,
              replacedByHash: null,
              userAgent: meta.userAgent,
              createdAt: now,
            },
          ],
          lastLoginAt: now,
        },
      ],
      { session },
    );

    let createdVendor: VendorDoc | null = null;
    if (input.role === 'VENDOR') {
      const [v] = await VendorModel.create(
        [
          {
            userId: createdUser._id,
            businessName: input.businessName!.trim(),
            slug: generateSlug(input.businessName!),
            ownerName: input.fullName,
            timezone: env.PLATFORM_DEFAULT_TIMEZONE,
            serviceRadiusKm: input.serviceRadiusKm ?? 25,
            approvalStatus: 'PENDING_APPROVAL',
            isActive: true,
          },
        ],
        { session },
      );
      createdVendor = v;
    }

    await recordAuditLog({
      actorId: createdUser._id,
      actorRole: createdUser.role,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: createdUser._id.toString(),
      afterState: {
        role: createdUser.role,
        vendorId: createdVendor?._id.toString() ?? null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return { user: createdUser, vendor: createdVendor };
  });

  const accessToken = signAccessToken({
    sub: user._id.toString(),
    role: user.role,
    ...(vendor ? { vendorId: vendor._id.toString() } : {}),
  });

  return {
    accessToken,
    rawRefreshToken,
    csrfToken,
    user: user.toJSON(),
    vendor: vendor ? vendor.toJSON() : null,
  };
}

export async function loginAccount(
  input: LoginInput,
  meta: RequestMeta,
): Promise<AuthSessionResult> {
  const normalizedIdentifier = input.identifier.trim();
  const isEmail = normalizedIdentifier.includes('@');
  const query = isEmail
    ? { email: normalizedIdentifier.toLowerCase() }
    : { phone: normalizedIdentifier };

  const userLookup = await UserModel.findOne(query).select('+passwordHash');
  if (!userLookup) {
    await recordAuditLog({
      actorRole: 'ANONYMOUS',
      action: 'LOGIN_FAILED',
      entityType: 'User',
      metadata: { reason: 'USER_NOT_FOUND', identifierType: isEmail ? 'email' : 'phone' },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });
    throw new UnauthorizedError('Invalid email/phone or password', 'INVALID_CREDENTIALS');
  }

  const passwordMatches = await bcrypt.compare(input.password, userLookup.passwordHash);
  if (!passwordMatches) {
    await recordAuditLog({
      actorId: userLookup._id,
      actorRole: userLookup.role,
      action: 'LOGIN_FAILED',
      entityType: 'User',
      entityId: userLookup._id.toString(),
      metadata: { reason: 'WRONG_PASSWORD' },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });
    throw new UnauthorizedError('Invalid email/phone or password', 'INVALID_CREDENTIALS');
  }

  if (!userLookup.isActive) {
    await recordAuditLog({
      actorId: userLookup._id,
      actorRole: userLookup.role,
      action: 'LOGIN_BLOCKED_SUSPENDED',
      entityType: 'User',
      entityId: userLookup._id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });
    throw new ForbiddenError(
      'Your account has been suspended. Please contact support.',
      'ACCOUNT_SUSPENDED',
    );
  }

  const rawRefreshToken = generateOpaqueToken(64);
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const familyId = generateOpaqueToken(16);
  const csrfToken = generateOpaqueToken(32);
  const now = new Date();

  const { user, vendor } = await runWithRetryTransaction(async (session) => {
    const dbUser = await UserModel.findById(userLookup._id)
      .select('+refreshTokenSessions')
      .session(session);
    if (!dbUser) {
      throw new UnauthorizedError('User not found', 'INVALID_CREDENTIALS');
    }

    // Prune expired sessions and cap retained session history cleanly
    const retained = dbUser.refreshTokenSessions
      .filter((s) => s.expiresAt > now)
      .slice(-(MAX_ACTIVE_SESSIONS - 1));

    retained.push({
      familyId,
      tokenHash,
      expiresAt: buildRefreshExpiry(now),
      revokedAt: null,
      replacedByHash: null,
      userAgent: meta.userAgent,
      createdAt: now,
    });

    dbUser.refreshTokenSessions = retained;
    dbUser.lastLoginAt = now;
    dbUser.markModified('refreshTokenSessions');
    await dbUser.save({ session });

    const vendorDoc =
      dbUser.role === 'VENDOR'
        ? await VendorModel.findOne({ userId: dbUser._id }).session(session)
        : null;

    await recordAuditLog({
      actorId: dbUser._id,
      actorRole: dbUser.role,
      action: 'LOGIN_SUCCESS',
      entityType: 'User',
      entityId: dbUser._id.toString(),
      metadata: { familyId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return { user: dbUser, vendor: vendorDoc };
  });

  const accessToken = signAccessToken({
    sub: user._id.toString(),
    role: user.role,
    ...(vendor ? { vendorId: vendor._id.toString() } : {}),
  });

  return {
    accessToken,
    rawRefreshToken,
    csrfToken,
    user: user.toJSON(),
    vendor: vendor ? vendor.toJSON() : null,
  };
}

export async function rotateRefreshToken(
  rawRefreshToken: string,
  meta: RequestMeta,
): Promise<
  | { status: 'ROTATED'; session: AuthSessionResult }
  | { status: 'REUSED' }
  | { status: 'EXPIRED' }
  | { status: 'INVALID' }
> {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const newRawRefreshToken = generateOpaqueToken(64);
  const newTokenHash = hashRefreshToken(newRawRefreshToken);
  const newCsrfToken = generateOpaqueToken(32);
  const now = new Date();

  const txOutcome = await runWithRetryTransaction(async (session) => {
    const dbUser = await UserModel.findOne({
      'refreshTokenSessions.tokenHash': tokenHash,
    })
      .select('+refreshTokenSessions')
      .session(session);

    if (!dbUser) {
      return { outcome: 'INVALID' as const };
    }

    const matchedSession = dbUser.refreshTokenSessions.find((s) => s.tokenHash === tokenHash);
    if (!matchedSession) {
      return { outcome: 'INVALID' as const };
    }

    // Reuse detection: token was already rotated or explicitly revoked!
    if (matchedSession.revokedAt !== null || matchedSession.replacedByHash !== null) {
      for (const s of dbUser.refreshTokenSessions) {
        if (s.familyId === matchedSession.familyId && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
      dbUser.markModified('refreshTokenSessions');
      await dbUser.save({ session });

      await recordAuditLog({
        actorId: dbUser._id,
        actorRole: dbUser.role,
        action: 'SECURITY_REFRESH_TOKEN_REUSE',
        entityType: 'User',
        entityId: dbUser._id.toString(),
        metadata: { familyId: matchedSession.familyId },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        requestId: meta.requestId,
        session,
      });

      // Return so the transaction commits the family revocation!
      return { outcome: 'REUSED' as const };
    }

    if (matchedSession.expiresAt <= now) {
      matchedSession.revokedAt = now;
      dbUser.markModified('refreshTokenSessions');
      await dbUser.save({ session });
      return { outcome: 'EXPIRED' as const };
    }

    if (!dbUser.isActive) {
      for (const s of dbUser.refreshTokenSessions) {
        if (s.revokedAt === null) s.revokedAt = now;
      }
      dbUser.markModified('refreshTokenSessions');
      await dbUser.save({ session });
      return { outcome: 'SUSPENDED' as const };
    }

    // Atomic rotation within same family
    matchedSession.revokedAt = now;
    matchedSession.replacedByHash = newTokenHash;
    dbUser.refreshTokenSessions.push({
      familyId: matchedSession.familyId,
      tokenHash: newTokenHash,
      expiresAt: buildRefreshExpiry(now),
      revokedAt: null,
      replacedByHash: null,
      userAgent: meta.userAgent,
      createdAt: now,
    });
    dbUser.markModified('refreshTokenSessions');
    await dbUser.save({ session });

    const vendorDoc =
      dbUser.role === 'VENDOR'
        ? await VendorModel.findOne({ userId: dbUser._id }).session(session)
        : null;

    await recordAuditLog({
      actorId: dbUser._id,
      actorRole: dbUser.role,
      action: 'TOKEN_REFRESHED',
      entityType: 'User',
      entityId: dbUser._id.toString(),
      metadata: { familyId: matchedSession.familyId },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return { outcome: 'ROTATED' as const, user: dbUser, vendor: vendorDoc };
  });

  if (txOutcome.outcome === 'INVALID') return { status: 'INVALID' };
  if (txOutcome.outcome === 'REUSED') return { status: 'REUSED' };
  if (txOutcome.outcome === 'EXPIRED') return { status: 'EXPIRED' };
  if (txOutcome.outcome === 'SUSPENDED') {
    throw new ForbiddenError('Account has been suspended', 'ACCOUNT_SUSPENDED');
  }

  const accessToken = signAccessToken({
    sub: txOutcome.user._id.toString(),
    role: txOutcome.user.role,
    ...(txOutcome.vendor ? { vendorId: txOutcome.vendor._id.toString() } : {}),
  });

  return {
    status: 'ROTATED',
    session: {
      accessToken,
      rawRefreshToken: newRawRefreshToken,
      csrfToken: newCsrfToken,
      user: txOutcome.user.toJSON(),
      vendor: txOutcome.vendor ? txOutcome.vendor.toJSON() : null,
    },
  };
}

export async function logoutAccount(
  rawRefreshToken: string | undefined,
  actorId: string | undefined,
  meta: RequestMeta,
): Promise<void> {
  if (!rawRefreshToken) return;
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const now = new Date();

  await runWithRetryTransaction(async (session) => {
    const dbUser = await UserModel.findOne({
      'refreshTokenSessions.tokenHash': tokenHash,
    })
      .select('+refreshTokenSessions')
      .session(session);

    if (!dbUser) return;

    const matchedSession = dbUser.refreshTokenSessions.find((s) => s.tokenHash === tokenHash);
    if (matchedSession) {
      // Revoke entire family on explicit logout to invalidate descendant/sibling copies cleanly
      for (const s of dbUser.refreshTokenSessions) {
        if (s.familyId === matchedSession.familyId && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
      dbUser.markModified('refreshTokenSessions');
      await dbUser.save({ session });
    }

    await recordAuditLog({
      actorId: actorId || dbUser._id,
      actorRole: dbUser.role,
      action: 'USER_LOGOUT',
      entityType: 'User',
      entityId: dbUser._id.toString(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });
  });
}

export async function getAuthenticatedProfile(userId: string) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new UnauthorizedError('User not found', 'INVALID_ACCESS_TOKEN');
  }
  const vendor = user.role === 'VENDOR' ? await VendorModel.findOne({ userId: user._id }) : null;

  return {
    user: user.toJSON(),
    vendor: vendor ? vendor.toJSON() : null,
  };
}
