import http from 'http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
// Import registered models so ensureCriticalIndexes syncs them on startup
import './modules/audit/audit.model';
import './modules/bookings/booking.model';
import './modules/bookings/idempotencyRecord.model';
import './modules/categories/category.model';
import './modules/equipment/equipment.model';
import './modules/inventory/inventoryAllocation.model';
import './modules/inventory/inventoryHold.model';
import './modules/jobs/sweeperLock.model';
import { startBackgroundWorkers, stopBackgroundWorkers } from './modules/jobs/sweepers.service';
import './modules/outbox/outboxEvent.model';
import './modules/packages/eventPackage.model';
import './modules/platformConfig/platformConfig.model';
import './modules/quotations/quotation.model';
import './modules/users/user.model';
import './modules/vendors/vendor.model';
import { initializeSocketServer } from './socket/socketServer';

async function bootstrap(): Promise<void> {
  await connectDatabase(env.MONGO_URI);

  const app = createApp();
  const httpServer = http.createServer(app);
  initializeSocketServer(httpServer);

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    startBackgroundWorkers();
    logger.info(`TentKart API Server listening on http://localhost:${env.PORT}`, {
      port: env.PORT,
      docsUrl: `http://localhost:${env.PORT}/api/docs`,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down TentKart server gracefully`);
    stopBackgroundWorkers();
    httpServer.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  logger.error('Failed to start TentKart API server', { error });
  process.exit(1);
});
