import { Router } from 'express';
import { getHealthStatus, getReadinessStatus } from './health.controller';

export const healthRouter = Router();

/**
 * @openapi
 * /health:
 *   get:
 *     summary: Liveness health check
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: API process is running
 */
healthRouter.get('/', getHealthStatus);

/**
 * @openapi
 * /health/ready:
 *   get:
 *     summary: Readiness probe checking MongoDB connectivity, replica set topology, and index verification
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Service is ready to handle traffic
 *       503:
 *         description: Database or critical indexes are not ready
 */
healthRouter.get('/ready', getReadinessStatus);
