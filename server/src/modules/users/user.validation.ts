import { z } from 'zod';
import { indianPhoneSchema, strongPasswordSchema } from '../auth/auth.validation';

export const updateProfileBodySchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: indianPhoneSchema.optional(),
    currentPassword: z.string().min(1).max(128).optional(),
    newPassword: strongPasswordSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.newPassword && !data.currentPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['currentPassword'],
        message: 'Current password is required to set a new password',
      });
    }
    if (!data.fullName && !data.phone && !data.newPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one field must be provided for update',
      });
    }
  });

export const addAddressBodySchema = z
  .object({
    label: z.string().trim().min(1).max(50),
    line1: z.string().trim().min(3).max(200),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN code must be 6 digits'),
    coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).optional(),
    isDefault: z.boolean().optional().default(false),
  })
  .strict();

export const addressIdParamSchema = z.object({
  addressId: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid address identifier'),
});

export type UpdateProfileInput = z.infer<typeof updateProfileBodySchema>;
export type AddAddressInput = z.infer<typeof addAddressBodySchema>;
