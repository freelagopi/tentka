import mongoose, { Document, Schema, Types } from 'mongoose';

export type UserRole = 'CUSTOMER' | 'VENDOR' | 'SUPER_ADMIN';

export interface SavedAddress {
  _id: Types.ObjectId;
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  location?: {
    type: 'Point';
    coordinates: [number, number];
  };
  isDefault: boolean;
}

export interface RefreshTokenSession {
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByHash: string | null;
  userAgent?: string;
  createdAt: Date;
}

export interface UserDoc extends Document {
  _id: Types.ObjectId;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  isEmailVerified: boolean;
  addresses: SavedAddress[];
  refreshTokenSessions: RefreshTokenSession[];
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const savedAddressSchema = new Schema<SavedAddress>(
  {
    label: { type: String, required: true, trim: true, maxlength: 50 },
    line1: { type: String, required: true, trim: true, maxlength: 200 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, required: true, trim: true, maxlength: 80 },
    pincode: { type: String, required: true, trim: true, match: /^\d{6}$/ },
    location: {
      type: {
        type: String,
        enum: ['Point'],
      },
      coordinates: {
        type: [Number],
      },
    },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true },
);

const refreshTokenSessionSchema = new Schema<RefreshTokenSession>(
  {
    familyId: { type: String, required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByHash: { type: String, default: null },
    userAgent: { type: String },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const userSchema = new Schema<UserDoc>(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['CUSTOMER', 'VENDOR', 'SUPER_ADMIN'],
      default: 'CUSTOMER',
      required: true,
    },
    isActive: { type: Boolean, default: true },
    isEmailVerified: { type: Boolean, default: false },
    addresses: { type: [savedAddressSchema], default: [] },
    refreshTokenSessions: { type: [refreshTokenSessionSchema], select: false, default: [] },
    lastLoginAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'users',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        delete ret.refreshTokenSessions;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ 'refreshTokenSessions.tokenHash': 1 });

export const UserModel =
  (mongoose.models.User as mongoose.Model<UserDoc> | undefined) ||
  mongoose.model<UserDoc>('User', userSchema);
