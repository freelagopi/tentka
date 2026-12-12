import { z } from 'zod';

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/\d/, 'Password must include at least one digit')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'Phone must be a valid 10-digit Indian mobile number');

export const registerBodySchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
    email: z.string().trim().email('Valid email address is required').toLowerCase(),
    phone: indianPhoneSchema,
    password: strongPasswordSchema,
    // SUPER_ADMIN is strictly forbidden on public registration
    role: z.enum(['CUSTOMER', 'VENDOR']).default('CUSTOMER'),
    businessName: z.string().trim().min(2).max(140).optional(),
    serviceRadiusKm: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role === 'VENDOR' && (!data.businessName || data.businessName.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['businessName'],
        message: 'Business name is required for vendor registration',
      });
    }
  });

export const loginBodySchema = z
  .object({
    identifier: z.string().trim().min(3, 'Email or 10-digit mobile number is required'),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerBodySchema>;
export type LoginInput = z.infer<typeof loginBodySchema>;
