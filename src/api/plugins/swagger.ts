import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

export default fp(async function swaggerPlugin(fastify: FastifyInstance) {
  await fastify.register(swagger, {
    openapi: {
      info: {
        title: 'Denizli Ulasim API',
        description: 'Production-grade transit routing backend for Denizli public transportation',
        version: '1.0.0',
      },
      servers: [{ url: '/' }],
      tags: [
        { name: 'routing', description: 'Route planning endpoints' },
        { name: 'stations', description: 'Station query endpoints' },
        { name: 'live', description: 'Live bus data endpoints' },
        { name: 'system', description: 'System health endpoints' },
      ],
    },
  });

  await fastify.register(swaggerUi, {
    routePrefix: '/docs',
  });
});
