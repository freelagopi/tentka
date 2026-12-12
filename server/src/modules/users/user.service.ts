import bcrypt from 'bcryptjs';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../utils/AppError';
import { runWithRetryTransaction } from '../../utils/transaction';
import { recordAuditLog } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.service';
import { UserModel } from './user.model';
import { AddAddressInput, UpdateProfileInput } from './user.validation';

export async function updateMyProfile(
  userId: string,
  input: UpdateProfileInput,
  meta: RequestMeta,
) {
  return runWithRetryTransaction(async (session) => {
    const user = await UserModel.findById(userId).select('+passwordHash').session(session);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const beforeState = {
      fullName: user.fullName,
      phone: user.phone,
    };

    if (input.phone && input.phone !== user.phone) {
      const conflict = await UserModel.findOne({
        phone: input.phone,
        _id: { $ne: user._id },
      }).session(session);
      if (conflict) {
        throw new ConflictError(
          'Phone number is already linked to another account',
          'DUPLICATE_PHONE',
        );
      }
      user.phone = input.phone;
    }

    if (input.fullName) {
      user.fullName = input.fullName;
    }

    if (input.newPassword && input.currentPassword) {
      const validCurrent = await bcrypt.compare(input.currentPassword, user.passwordHash);
      if (!validCurrent) {
        throw new UnauthorizedError('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
      }
      user.passwordHash = await bcrypt.hash(input.newPassword, 12);
    }

    await user.save({ session });

    await recordAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: 'PROFILE_UPDATED',
      entityType: 'User',
      entityId: user._id.toString(),
      beforeState,
      afterState: {
        fullName: user.fullName,
        phone: user.phone,
        passwordChanged: Boolean(input.newPassword),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      session,
    });

    return user.toJSON();
  });
}

export async function addMyAddress(userId: string, input: AddAddressInput) {
  return runWithRetryTransaction(async (session) => {
    const user = await UserModel.findById(userId).session(session);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    if (input.isDefault) {
      for (const addr of user.addresses) {
        addr.isDefault = false;
      }
    }

    user.addresses.push({
      label: input.label,
      line1: input.line1,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
      ...(input.coordinates ? { location: { type: 'Point', coordinates: input.coordinates } } : {}),
      isDefault: input.isDefault || user.addresses.length === 0,
    } as never);

    await user.save({ session });
    return user.toJSON().addresses;
  });
}

export async function deleteMyAddress(userId: string, addressId: string) {
  return runWithRetryTransaction(async (session) => {
    const user = await UserModel.findById(userId).session(session);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const exists = user.addresses.some((a) => a._id.toString() === addressId);
    if (!exists) {
      throw new NotFoundError('Address not found', 'ADDRESS_NOT_FOUND');
    }

    user.addresses = user.addresses.filter((a) => a._id.toString() !== addressId);
    await user.save({ session });
    return user.toJSON().addresses;
  });
}
