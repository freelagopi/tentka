import { Request, Response } from 'express';
import { getDbStatus } from '../../config/db';
import { env, getEffectiveDeploymentEnv, isDemoModeAllowed } from '../../config/env';

export function getHealthStatus(req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    message: 'TentKart API is alive',
    data: {
      service: 'tentkart-api',
      status: 'ok',
      environment: getEffectiveDeploymentEnv(env),
      nodeEnv: env.NODE_ENV,
      demoModeEnabled: isDemoModeAllowed(env),
      workersEnabled: env.NODE_ENV !== 'test',
      timezone: env.PLATFORM_DEFAULT_TIMEZONE,
      uptimeSeconds: Math.round(process.uptime()),
      timestampUtc: new Date().toISOString(),
      requestId: req.requestId,
    },
  });
}

export function getReadinessStatus(req: Request, res: Response): void {
  const dbStatus = getDbStatus();
  const isReady = dbStatus.connected && dbStatus.indexesVerified;

  res.status(isReady ? 200 : 503).json({
    success: isReady,
    message: isReady ? 'TentKart API is ready' : 'Service dependencies are not ready',
    data: {
      status: isReady ? 'ready' : 'not_ready',
      environment: getEffectiveDeploymentEnv(env),
      demoModeEnabled: isDemoModeAllowed(env),
      database: dbStatus,
      integrationsConfigured: {
        cloudinary: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY),
        googleMaps: Boolean(env.GOOGLE_MAPS_SERVER_API_KEY),
        razorpay: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
      },
      timestampUtc: new Date().toISOString(),
      requestId: req.requestId,
    },
  });
}
