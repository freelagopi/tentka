import { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import { addMyAddress, deleteMyAddress, updateMyProfile } from './user.service';
import { AddAddressInput, UpdateProfileInput } from './user.validation';

export const updateProfileController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw new UnauthorizedError('Authentication required');

  const updated = await updateMyProfile(req.auth.userId, req.body as UpdateProfileInput, {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    requestId: req.requestId,
  });

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    data: { user: updated },
  });
});

export const addAddressController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw new UnauthorizedError('Authentication required');

  const addresses = await addMyAddress(req.auth.userId, req.body as AddAddressInput);

  res.status(201).json({
    success: true,
    message: 'Address saved',
    data: { addresses },
  });
});

export const deleteAddressController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw new UnauthorizedError('Authentication required');

  const addresses = await deleteMyAddress(req.auth.userId, req.params.addressId);

  res.status(200).json({
    success: true,
    message: 'Address deleted',
    data: { addresses },
  });
});
