import { z } from 'zod';

export const vendorProfileFormSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required').max(140),
  ownerName: z.string().trim().min(2, 'Owner name is required').max(120),
  description: z.string().trim().max(2000),
  contactEmail: z.string().trim().email('Enter valid email').or(z.literal('')),
  contactPhone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Enter valid 10-digit Indian mobile')
    .or(z.literal('')),
  timezone: z.string().trim().min(2),
  logoUrl: z.string().trim().url('Must be valid image URL').or(z.literal('')),
  bannerUrl: z.string().trim().url('Must be valid banner URL').or(z.literal('')),
  line1: z.string().trim().min(3, 'Street / shop address required').max(200),
  landmark: z.string().trim().max(120),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().min(2, 'State is required').max(80),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'PIN code must be 6 digits'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  serviceRadiusKm: z.coerce.number().int().min(1).max(200),
  openTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  closeTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  setupPolicyNote: z.string().trim().max(600),
  pickupPolicyNote: z.string().trim().max(600),
  baseDeliveryFeeInr: z.coerce.number().min(0),
  perKmDeliveryFeeInr: z.coerce.number().min(0),
  defaultInstallationFeeInr: z.coerce.number().min(0),
  advancePaymentPercent: z.coerce.number().int().min(10).max(100),
  gstRegistered: z.boolean(),
});

export const equipmentFormSchema = z.object({
  categoryId: z.string().min(1, 'Select an equipment category'),
  name: z.string().trim().min(2, 'Equipment name is required').max(140),
  description: z.string().trim().max(2000),
  imageUrl: z.string().trim().url('Enter valid image URL').or(z.literal('')),
  totalQuantity: z.coerce.number().int().min(0).max(100000),
  dailyRateInr: z.coerce.number().min(1, 'Daily rental rate must be at least ₹1'),
  securityDepositInr: z.coerce.number().min(0),
  installationChargeInr: z.coerce.number().min(0),
  setupBufferDays: z.coerce.number().int().min(0).max(14),
  pickupBufferDays: z.coerce.number().int().min(0).max(14),
  minOrderQuantity: z.coerce.number().int().min(1).max(10000),
  unitLabel: z.string().trim().min(1).max(30),
  isAvailable: z.boolean(),
});

export const packageFormSchema = z.object({
  name: z.string().trim().min(2, 'Package name is required').max(140),
  eventType: z.string().trim().min(2, 'Event type is required').max(60),
  guestCapacity: z.coerce.number().int().min(1).max(50000),
  description: z.string().trim().max(1500),
  imageUrl: z.string().trim().url('Enter valid image URL').or(z.literal('')),
  packageDailyRateInr: z.coerce.number().min(1, 'Package daily rate must be at least ₹1'),
  installationChargeInr: z.coerce.number().min(0),
  securityDepositInr: z.coerce.number().min(0),
  setupBufferDays: z.coerce.number().int().min(0).max(14),
  pickupBufferDays: z.coerce.number().int().min(0).max(14),
  isActive: z.boolean(),
});

export const kycDetailsFormSchema = z.object({
  panNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter valid 10-character PAN (e.g. ABCDE1234F)'),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid 15-character GSTIN')
    .or(z.literal('')),
  businessRegistrationNumber: z.string().trim().max(80),
  bankAccountName: z.string().trim().min(2, 'Account holder name required').max(120),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^\d{9,18}$/, 'Bank account must be 9 to 18 digits'),
  ifscCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter valid 11-character IFSC'),
});
