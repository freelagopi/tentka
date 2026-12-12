import { z } from 'zod';

export const passwordFieldSchema = z
  .string()
  .min(8, 'Minimum 8 characters required')
  .max(128, 'Maximum 128 characters allowed')
  .regex(/[A-Z]/, 'Include at least 1 uppercase letter')
  .regex(/[a-z]/, 'Include at least 1 lowercase letter')
  .regex(/\d/, 'Include at least 1 number')
  .regex(/[^A-Za-z0-9]/, 'Include at least 1 special character');

export const phoneFieldSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');

export const loginFormSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your email or 10-digit phone number'),
  password: z.string().min(1, 'Password is required'),
});

export const registerCustomerFormSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(120),
    email: z.string().trim().email('Valid email is required'),
    phone: phoneFieldSchema,
    password: passwordFieldSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export const registerVendorFormSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Owner name is required').max(120),
    businessName: z.string().trim().min(2, 'Tent house / business name is required').max(140),
    serviceRadiusKm: z.coerce.number().int().min(1).max(200),
    email: z.string().trim().email('Valid business email is required'),
    phone: phoneFieldSchema,
    password: passwordFieldSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export const updateProfileFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  phone: phoneFieldSchema,
});

export const addAddressFormSchema = z.object({
  label: z.string().trim().min(1, 'Label required (e.g. Home, Venue)').max(50),
  line1: z.string().trim().min(3, 'Street / Venue line is required').max(200),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().min(2, 'State is required').max(80),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter valid 6-digit PIN code'),
});
