import { Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AccessTokenPayload } from '../middlewares/auth.middleware';
import { recordAuditLog } from '../modules/audit/audit.service';
import { UserModel, UserRole } from '../modules/users/user.model';
import { VendorModel } from '../modules/vendors/vendor.model';

export interface SocketIdentity {
  userId: string;
  role: UserRole;
  vendorId?: string;
}

let ioInstance: SocketIOServer | null = null;

export function initializeSocketServer(httpServer: HttpServer): SocketIOServer {
  const allowedOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim());

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  // Handshake JWT authentication + active account verification
  io.use(async (socket, next) => {
    try {
      const authToken =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice('Bearer '.length).trim()
          : undefined);

      if (!authToken) {
        return next(new Error('UNAUTHORIZED'));
      }

      const decoded = jwt.verify(authToken, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
      const user = await UserModel.findById(decoded.sub);
      if (!user || !user.isActive) {
        return next(new Error('UNAUTHORIZED'));
      }

      let vendorId: string | undefined;
      if (user.role === 'VENDOR') {
        const vendor = await VendorModel.findOne({ userId: user._id });
        if (!vendor || !vendor.isActive) {
          return next(new Error('UNAUTHORIZED'));
        }
        vendorId = vendor._id.toString();
      }

      socket.data.identity = {
        userId: user._id.toString(),
        role: user.role,
        vendorId,
      } satisfies SocketIdentity;

      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const identity = socket.data.identity as SocketIdentity;
    logger.debug('Authenticated Socket.IO client connected', {
      socketId: socket.id,
      userId: identity.userId,
      role: identity.role,
    });

    // Auto-join personal user room safely
    socket.join(`user:${identity.userId}`);
    if (identity.vendorId) {
      socket.join(`vendor:${identity.vendorId}`);
    }

    socket.on(
      'room:join',
      async (
        payload: { room?: string } | undefined,
        ack?: (res: { ok: boolean; code?: string; message?: string }) => void,
      ) => {
        const requestedRoom = typeof payload?.room === 'string' ? payload.room.trim() : '';

        const reject = async (reason: string) => {
          await recordAuditLog({
            actorId: identity.userId,
            actorRole: identity.role,
            action: 'SECURITY_SOCKET_UNAUTHORIZED_JOIN',
            entityType: 'SocketRoom',
            entityId: requestedRoom,
            metadata: { reason, socketId: socket.id },
          });
          socket.emit('room:error', { code: 'FORBIDDEN', message: reason });
          ack?.({ ok: false, code: 'FORBIDDEN', message: reason });
        };

        if (requestedRoom.startsWith('user:')) {
          const targetUserId = requestedRoom.slice('user:'.length);
          if (targetUserId === identity.userId || identity.role === 'SUPER_ADMIN') {
            socket.join(requestedRoom);
            ack?.({ ok: true });
            return;
          }
          await reject('Cannot subscribe to another user room');
          return;
        }

        if (requestedRoom.startsWith('vendor:')) {
          const targetVendorId = requestedRoom.slice('vendor:'.length);
          if (
            (identity.role === 'VENDOR' && targetVendorId === identity.vendorId) ||
            identity.role === 'SUPER_ADMIN'
          ) {
            socket.join(requestedRoom);
            ack?.({ ok: true });
            return;
          }
          await reject('Cannot subscribe to another vendor room');
          return;
        }

        if (requestedRoom === 'admin:alerts') {
          if (identity.role === 'SUPER_ADMIN') {
            socket.join(requestedRoom);
            ack?.({ ok: true });
            return;
          }
          await reject('Admin alerts room requires SUPER_ADMIN role');
          return;
        }

        await reject('Room type is unknown or unauthorized in current phase');
      },
    );

    socket.on('disconnect', (reason) => {
      logger.debug('Socket.IO client disconnected', { socketId: socket.id, reason });
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}
