import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { loadConfig } from './config/index.js';
import { createLogger } from './utils/logger.js';
import { AppError } from './utils/errors.js';
import redisPlugin from './api/plugins/redis.js';
import postgresPlugin from './api/plugins/postgres.js';
import swaggerPlugin from './api/plugins/swagger.js';
import { healthRoutes } from './api/routes/health.js';
import { routeRoutes } from './api/routes/route.js';
import { stationRoutes } from './api/routes/stations.js';
import { liveRoutes } from './api/routes/live.js';
import { searchRoutes } from './api/routes/search.js';
import { DataSyncService } from './services/data-sync.js';
import { WalkingService } from './services/walking.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function main(): Promise<void> {
  const config = loadConfig();
  createLogger();

  const isDev = config.NODE_ENV === 'development';

  const fastify = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      ...(isDev && {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'HH:MM:ss' },
        },
      }),
    },
    trustProxy: true,
    ajv: {
      customOptions: {
        removeAdditional: 'all',
        coerceTypes: true,
        useDefaults: true,
      },
    },
  });

  await fastify.register(cors, { origin: true });
  await fastify.register(swaggerPlugin);
  await fastify.register(redisPlugin);
  await fastify.register(postgresPlugin);
  await fastify.register(fastifyStatic, {
    root: join(__dirname, '..', 'public'),
    prefix: '/',
  });

  fastify.setErrorHandler((error: Error & { validation?: unknown; statusCode?: number }, _request, reply) => {
    if (error instanceof AppError) {
      reply.status(error.statusCode).send({
        error: error.code,
        message: error.message,
        statusCode: error.statusCode,
      });
      return;
    }

    if (error.validation) {
      reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: error.message,
        statusCode: 400,
      });
      return;
    }

    fastify.log.error(error, 'Unhandled error');
    reply.status(500).send({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      statusCode: 500,
    });
  });

  const walkingService = new WalkingService();
  const dataSync = new DataSyncService(fastify.redis, fastify.db, walkingService);
  await fastify.register(healthRoutes, { dataSync });
  await fastify.register(routeRoutes, { dataSync });
  await fastify.register(stationRoutes, { dataSync });
  await fastify.register(liveRoutes, { dataSync });
  await fastify.register(searchRoutes);

  dataSync.initialize().catch((err) => {
    fastify.log.error({ error: String(err) }, 'Data sync initialization failed');
  });

  const shutdown = async (signal: string) => {
    fastify.log.info({ signal }, 'Received shutdown signal');
    await dataSync.shutdown();
    await fastify.close();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  await fastify.listen({ port: config.PORT, host: config.HOST });
  fastify.log.info(`Server listening on http://${config.HOST}:${config.PORT}`);
  fastify.log.info(`API docs available at http://${config.HOST}:${config.PORT}/docs`);
}

main().catch((err) => {
  console.error('\n\x1b[31m━━━ STARTUP HATASI ━━━\x1b[0m\n');
  console.error(err instanceof Error ? err.message : String(err));
  console.error('\n\x1b[33m→ "pnpm check" ile servislerin durumunu kontrol et.\x1b[0m\n');
  process.exit(1);
});
