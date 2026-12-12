import { create } from 'zustand';

export type UserRole = 'CUSTOMER' | 'VENDOR' | 'SUPER_ADMIN';

export interface SavedAddress {
  _id: string;
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface AuthUser {
  _id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  isEmailVerified: boolean;
  addresses?: SavedAddress[];
  createdAt?: string;
}

export interface AuthVendor {
  _id: string;
  userId: string;
  businessName: string;
  slug: string;
  ownerName: string;
  timezone: string;
  serviceRadiusKm: number;
  approvalStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  isActive: boolean;
}

export type AuthStatus = 'initializing' | 'authenticated' | 'unauthenticated' | 'session_expired';

interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  vendor: AuthVendor | null;
  status: AuthStatus;
  setSession: (payload: { accessToken: string; user: AuthUser; vendor: AuthVendor | null }) => void;
  setUser: (user: AuthUser) => void;
  setUnauthenticated: () => void;
  markSessionExpired: () => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  // Access token is intentionally kept in memory only (never localStorage)
  accessToken: null,
  user: null,
  vendor: null,
  status: 'initializing',
  setSession: ({ accessToken, user, vendor }) =>
    set({
      accessToken,
      user,
      vendor,
      status: 'authenticated',
    }),
  setUser: (user) => set({ user }),
  setUnauthenticated: () =>
    set({
      accessToken: null,
      user: null,
      vendor: null,
      status: 'unauthenticated',
    }),
  markSessionExpired: () =>
    set({
      accessToken: null,
      user: null,
      vendor: null,
      status: 'session_expired',
    }),
  clearSession: () =>
    set({
      accessToken: null,
      user: null,
      vendor: null,
      status: 'unauthenticated',
    }),
}));

export function getHomePathForRole(role?: UserRole): string {
  if (role === 'VENDOR') return '/vendor';
  if (role === 'SUPER_ADMIN') return '/admin';
  return '/';
}
