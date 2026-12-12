import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@/stores/useAuthStore';

/**
 * Connects directly to the configured Socket.IO origin (e.g. Render WSS endpoint in staging)
 * when set via VITE_SOCKET_URL, or falls back to same-origin /socket.io proxy in local Vite dev.
 * Vercel external rewrites are reserved for REST HTTP (/api/*) rather than persistent WebSockets.
 */
export function createAuthenticatedSocket(): Socket | null {
  const token = useAuthStore.getState().accessToken;
  if (!token) {
    return null;
  }

  const socketUrl = import.meta.env.VITE_SOCKET_URL?.trim() || undefined;
  return io(socketUrl, {
    withCredentials: true,
    transports: ['websocket', 'polling'],
    auth: { token },
  });
}
