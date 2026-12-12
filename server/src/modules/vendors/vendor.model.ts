import mongoose, { Document, Schema, Types } from 'mongoose';

export type VendorApprovalStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export type KycVerificationStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED';

export type KycDocType = 'PAN' | 'GST' | 'BANK_PROOF' | 'SHOP_LICENSE';

export interface VendorApprovalHistoryEntry {
  fromStatus: VendorApprovalStatus;
  toStatus: VendorApprovalStatus;
  reason: string;
  adminId: Types.ObjectId;
  decidedAt: Date;
}

export interface KycDecisionHistoryEntry {
  decision: 'VERIFIED' | 'REJECTED';
  reason: string;
  adminId: Types.ObjectId;
  decidedAt: Date;
}

export interface KycDocumentRecord {
  _id: Types.ObjectId;
  docType: KycDocType;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  publicId: string;
  resourceType: string;
  deliveryType: 'authenticated';
  verified: boolean;
  uploadedAt: Date;
}

export interface MediaAsset {
  publicId: string;
  url: string;
}

export interface VendorPricingConfig {
  baseDeliveryFeePaise: number;
  perKmDeliveryFeePaise: number;
  defaultInstallationFeePaise: number;
  advancePaymentPercent: number;
  commissionRateBps: number | null;
  approvalSlaHours: number;
  gstRegistered: boolean;
}

export interface VendorDoc extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  businessName: string;
  slug: string;
  ownerName: string;
  description: string;
  contactEmail?: string;
  contactPhone?: string;
  timezone: string;
  logo?: MediaAsset;
  bannerImages: MediaAsset[];
  address: {
    line1: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
  };
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  serviceRadiusKm: number;
  serviceablePincodes: string[];
  operatingHours: {
    openTime: string;
    closeTime: string;
    daysOpen: string[];
  };
  policies: {
    setupPolicyNote: string;
    pickupPolicyNote: string;
  };
  kyc?: {
    verificationStatus?: KycVerificationStatus;
    rejectionReason?: string;
    reviewedByAdminId?: Types.ObjectId | null;
    panNumberEncrypted?: string;
    panMasked?: string;
    gstin?: string;
    businessRegistrationNumber?: string;
    bankAccountName?: string;
    bankAccountNumberEncrypted?: string;
    bankAccountMasked?: string;
    ifscCode?: string;
    submittedAt?: Date;
    reviewedAt?: Date;
    documents: KycDocumentRecord[];
    kycHistory?: KycDecisionHistoryEntry[];
  };
  pricingConfig: VendorPricingConfig;
  ratingSummary: {
    average: number;
    count: number;
  };
  approvalStatus: VendorApprovalStatus;
  rejectionReason?: string;
  lastDecisionByAdminId?: Types.ObjectId | null;
  lastDecisionAt?: Date | null;
  approvalHistory?: VendorApprovalHistoryEntry[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const mediaAssetSchema = new Schema<MediaAsset>(
  {
    publicId: { type: String, required: true },
    url: { type: String, required: true },
  },
  { _id: false },
);

const kycDocumentSchema = new Schema<KycDocumentRecord>(
  {
    docType: {
      type: String,
      enum: ['PAN', 'GST', 'BANK_PROOF', 'SHOP_LICENSE'],
      required: true,
    },
    originalFilename: { type: String, required: true, maxlength: 180 },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    publicId: { type: String, required: true },
    resourceType: { type: String, required: true },
    deliveryType: {
      type: String,
      enum: ['authenticated'],
      default: 'authenticated',
      required: true,
    },
    verified: { type: Boolean, default: false },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const vendorSchema = new Schema<VendorDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    businessName: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    ownerName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    description: { type: String, default: '', maxlength: 2000 },
    contactEmail: { type: String, lowercase: true, trim: true, default: '' },
    contactPhone: { type: String, trim: true, default: '' },
    timezone: { type: String, required: true, default: 'Asia/Kolkata' },
    logo: { type: mediaAssetSchema },
    bannerImages: { type: [mediaAssetSchema], default: [] },
    address: {
      line1: { type: String, default: '' },
      landmark: { type: String, default: '' },
      city: { type: String, default: 'Bengaluru', index: true },
      state: { type: String, default: 'Karnataka' },
      pincode: { type: String, default: '560001' },
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
        required: true,
      },
      coordinates: {
        type: [Number],
        default: [77.5946, 12.9716],
        required: true,
      },
    },
    serviceRadiusKm: { type: Number, required: true, min: 1, max: 200, default: 25 },
    serviceablePincodes: { type: [String], default: [] },
    operatingHours: {
      openTime: { type: String, default: '08:00' },
      closeTime: { type: String, default: '22:00' },
      daysOpen: {
        type: [String],
        default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      },
    },
    policies: {
      setupPolicyNote: { type: String, default: '', maxlength: 600 },
      pickupPolicyNote: { type: String, default: '', maxlength: 600 },
    },
    // Strictly select: false so KYC/bank fields can never leak to public queries
    kyc: {
      type: {
        verificationStatus: {
          type: String,
          enum: ['NOT_SUBMITTED', 'SUBMITTED', 'VERIFIED', 'REJECTED'],
          default: 'NOT_SUBMITTED',
        },
        rejectionReason: { type: String, default: '' },
        reviewedByAdminId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
        panNumberEncrypted: String,
        panMasked: String,
        gstin: String,
        businessRegistrationNumber: String,
        bankAccountName: String,
        bankAccountNumberEncrypted: String,
        bankAccountMasked: String,
        ifscCode: String,
        submittedAt: Date,
        reviewedAt: Date,
        documents: { type: [kycDocumentSchema], default: [] },
        kycHistory: {
          type: [
            new Schema(
              {
                decision: { type: String, enum: ['VERIFIED', 'REJECTED'], required: true },
                reason: { type: String, default: '' },
                adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
                decidedAt: { type: Date, default: Date.now },
              },
              { _id: false },
            ),
          ],
          default: [],
        },
      },
      select: false,
    },
    pricingConfig: {
      baseDeliveryFeePaise: { type: Number, default: 50000, min: 0 },
      perKmDeliveryFeePaise: { type: Number, default: 3000, min: 0 },
      defaultInstallationFeePaise: { type: Number, default: 0, min: 0 },
      advancePaymentPercent: { type: Number, default: 30, min: 10, max: 100 },
      commissionRateBps: { type: Number, default: null, select: false },
      approvalSlaHours: { type: Number, default: 12, min: 1, max: 72 },
      gstRegistered: { type: Boolean, default: true },
    },
    ratingSummary: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0, min: 0 },
    },
    approvalStatus: {
      type: String,
      enum: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'],
      default: 'PENDING_APPROVAL',
    },
    rejectionReason: { type: String, default: '' },
    lastDecisionByAdminId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    lastDecisionAt: { type: Date, default: null },
    approvalHistory: {
      type: [
        new Schema(
          {
            fromStatus: {
              type: String,
              enum: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'],
              required: true,
            },
            toStatus: {
              type: String,
              enum: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'],
              required: true,
            },
            reason: { type: String, default: '' },
            adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
            decidedAt: { type: Date, default: Date.now },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    collection: 'vendors',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.kyc;
        delete ret.__v;
        if (ret.pricingConfig && typeof ret.pricingConfig === 'object') {
          delete (ret.pricingConfig as Record<string, unknown>).commissionRateBps;
        }
        return ret;
      },
    },
  },
);

vendorSchema.index({ location: '2dsphere' });
vendorSchema.index({ approvalStatus: 1, isActive: 1 });
vendorSchema.index({ businessName: 'text', 'address.city': 'text' });

export const VendorModel =
  (mongoose.models.Vendor as mongoose.Model<VendorDoc> | undefined) ||
  mongoose.model<VendorDoc>('Vendor', vendorSchema);
