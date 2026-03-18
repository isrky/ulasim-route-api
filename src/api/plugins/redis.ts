import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { getConfig } from '../../config/index.js';

declare module 'fastify' {
  interface FastifyInstance {
    redis: Redis;
  }
}

export default fp(async function redisPlugin(fastify: FastifyInstance) {
  const config = getConfig();

  fastify.log.info({ host: config.REDIS_HOST, port: config.REDIS_PORT }, 'Connecting to Redis...');

  const redis = new Redis({
    host: config.REDIS_HOST,
    port: config.REDIS_PORT,
    password: config.REDIS_PASSWORD || undefined,
    db: config.REDIS_DB,
    maxRetriesPerRequest: 3,
    retryStrategy(times: number) {
      const delay = Math.min(times * 200, 2000);
      return delay;
    },
    lazyConnect: true,
  });

  try {
    await redis.connect();
  } catch (err) {
    const msg = String(err);
    if (msg.includes('ECONNREFUSED')) {
      throw new Error(
        `Redis baglantisi reddedildi (${config.REDIS_HOST}:${config.REDIS_PORT}).\n` +
        `  → "devbox run redis:start" veya "redis-server --daemonize yes" calistir.\n` +
        `  → "pnpm check" ile tum servisleri kontrol et.`,
      );
    }
    throw new Error(`Redis baglanti hatasi: ${msg}`);
  }

  fastify.log.info('Redis connected');
  fastify.decorate('redis', redis);

  fastify.addHook('onClose', async () => {
    await redis.quit();
    fastify.log.info('Redis disconnected');
  });
});
