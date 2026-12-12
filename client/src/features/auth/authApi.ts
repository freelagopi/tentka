import { apiClient, performSingleFlightRefresh, readCookie } from '@/lib/axios';
import { AuthUser, AuthVendor, SavedAddress, useAuthStore } from '@/stores/useAuthStore';

export interface AuthPayload {
  accessToken: string;
  user: AuthUser;
  vendor: AuthVendor | null;
}

export async function initializeAuthSession(): Promise<void> {
  if (useAuthStore.getState().status !== 'initializing') {
    return;
  }

  const csrfCookie = readCookie('csrf_token');
  if (!csrfCookie) {
    useAuthStore.getState().setUnauthenticated();
    return;
  }

  const token = await performSingleFlightRefresh();
  if (!token) {
    useAuthStore.getState().setUnauthenticated();
  }
}

export async function loginRequest(payload: {
  identifier: string;
  password: string;
}): Promise<AuthPayload> {
  const response = await apiClient.post<{ data: AuthPayload }>('/auth/login', payload);
  return response.data.data;
}

export async function registerCustomerRequest(payload: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<AuthPayload> {
  const response = await apiClient.post<{ data: AuthPayload }>('/auth/register', {
    ...payload,
    role: 'CUSTOMER',
  });
  return response.data.data;
}

export async function registerVendorRequest(payload: {
  fullName: string;
  businessName: string;
  serviceRadiusKm: number;
  email: string;
  phone: string;
  password: string;
}): Promise<AuthPayload> {
  const response = await apiClient.post<{ data: AuthPayload }>('/auth/register', {
    ...payload,
    role: 'VENDOR',
  });
  return response.data.data;
}

export async function logoutRequest(): Promise<void> {
  try {
    await apiClient.post('/auth/logout');
  } finally {
    useAuthStore.getState().clearSession();
  }
}

export async function updateProfileRequest(payload: {
  fullName?: string;
  phone?: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<AuthUser> {
  const response = await apiClient.patch<{ data: { user: AuthUser } }>('/users/me', payload);
  useAuthStore.getState().setUser(response.data.data.user);
  return response.data.data.user;
}

export async function fetchDemoModeStatus(): Promise<{
  demoModeEnabled: boolean;
  environment: string;
}> {
  const clientEnvFlag = (import.meta.env.VITE_APP_ENV || '').toLowerCase();
  if (clientEnvFlag === 'production') {
    return { demoModeEnabled: false, environment: 'production' };
  }
  try {
    const response = await apiClient.get<{
      data?: { demoModeEnabled?: boolean; environment?: string };
    }>('/health');
    const envName = response.data?.data?.environment || 'development';
    const enabled = envName !== 'production' && Boolean(response.data?.data?.demoModeEnabled);
    return { demoModeEnabled: enabled, environment: envName };
  } catch {
    return { demoModeEnabled: false, environment: 'unknown' };
  }
}

export async function addAddressRequest(payload: {
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  isDefault?: boolean;
}): Promise<SavedAddress[]> {
  const response = await apiClient.post<{ data: { addresses: SavedAddress[] } }>(
    '/users/me/addresses',
    payload,
  );
  const current = useAuthStore.getState().user;
  if (current) {
    useAuthStore.getState().setUser({ ...current, addresses: response.data.data.addresses });
  }
  return response.data.data.addresses;
}

export async function deleteAddressRequest(addressId: string): Promise<SavedAddress[]> {
  const response = await apiClient.delete<{ data: { addresses: SavedAddress[] } }>(
    `/users/me/addresses/${addressId}`,
  );
  const current = useAuthStore.getState().user;
  if (current) {
    useAuthStore.getState().setUser({ ...current, addresses: response.data.data.addresses });
  }
  return response.data.data.addresses;
}
