import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { AuthUser, AuthVendor, useAuthStore } from '@/stores/useAuthStore';

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

interface RefreshResponse {
  success: boolean;
  data: {
    accessToken: string;
    user: AuthUser;
    vendor: AuthVendor | null;
  };
}

let activeRefreshPromise: Promise<string | null> | null = null;

export async function performSingleFlightRefresh(): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const csrfToken = readCookie('csrf_token');
      if (!csrfToken) {
        return null;
      }

      const response = await apiClient.post<RefreshResponse>(
        '/auth/refresh',
        {},
        {
          headers: {
            'X-CSRF-Token': csrfToken,
          },
        },
      );

      const { accessToken, user, vendor } = response.data.data;
      useAuthStore.getState().setSession({ accessToken, user, vendor });
      return accessToken;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

apiClient.interceptors.request.use((config) => {
  const accessToken = useAuthStore.getState().accessToken;
  if (accessToken && config.headers) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }

  const csrfToken = readCookie('csrf_token');
  if (csrfToken && config.headers) {
    config.headers['X-CSRF-Token'] = csrfToken;
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const url = originalRequest?.url || '';

    const isAuthRoute =
      url.includes('/auth/login') ||
      url.includes('/auth/register') ||
      url.includes('/auth/refresh');

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthRoute) {
      originalRequest._retry = true;
      const wasAuthenticated = useAuthStore.getState().status === 'authenticated';
      const newToken = await performSingleFlightRefresh();

      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(originalRequest);
      }

      if (wasAuthenticated) {
        useAuthStore.getState().markSessionExpired();
      } else {
        useAuthStore.getState().setUnauthenticated();
      }
    }

    return Promise.reject(error);
  },
);

export interface ReadinessPayload {
  status: 'ready' | 'not_ready';
  database: {
    connected: boolean;
    topology: 'replica_set' | 'standalone' | 'unknown';
    supportsTransactions: boolean;
    indexesVerified: boolean;
  };
  integrationsConfigured: {
    cloudinary: boolean;
    googleMaps: boolean;
    razorpay: boolean;
  };
  timestampUtc: string;
  requestId: string;
}

export async function fetchReadiness(): Promise<ReadinessPayload> {
  const response = await apiClient.get<{ data: ReadinessPayload }>('/health/ready');
  return response.data.data;
}

export function extractApiErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(err)) {
    const payload = err.response?.data as
      { error?: { message?: string; details?: Array<{ message?: string }> } } | undefined;
    if (payload?.error?.details?.length && payload.error.details[0]?.message) {
      return payload.error.details[0].message;
    }
    if (payload?.error?.message) {
      return payload.error.message;
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
