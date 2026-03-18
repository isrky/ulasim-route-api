import type { FastifyInstance } from 'fastify';
import type { DataSyncService } from '../../services/data-sync.js';

export async function healthRoutes(
  fastify: FastifyInstance,
  opts: { dataSync: DataSyncService },
): Promise<void> {
  const { dataSync } = opts;

  fastify.get(
    '/api/health',
    {
      schema: {
        tags: ['system'],
        summary: 'System health check',
        response: {
          200: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              ready: { type: 'boolean' },
              graph: {
                type: 'object',
                properties: {
                  stops: { type: 'integer' },
                  routes: { type: 'integer' },
                  transferEdges: { type: 'integer' },
                },
              },
              spatialIndex: {
                type: 'object',
                properties: {
                  size: { type: 'integer' },
                },
              },
              estimator: {
                type: 'object',
                properties: {
                  learnedEdges: { type: 'integer' },
                },
              },
              headways: {
                type: 'object',
                properties: {
                  routesWithData: { type: 'integer' },
                },
              },
              meta: { type: 'object', additionalProperties: { type: 'string' } },
            },
          },
        },
      },
    },
    async (_request, _reply) => {
      const graph = dataSync.getGraph();
      const db = dataSync.getDatabaseService();
      const meta = await db.getAllMeta();

      return {
        status: dataSync.isReady() ? 'healthy' : 'initializing',
        ready: dataSync.isReady(),
        graph: graph
          ? {
              stops: graph.stopCount,
              routes: graph.routeCount,
              transferEdges: graph.transferEdgeCount,
            }
          : null,
        spatialIndex: {
          size: dataSync.getSpatialIndex().size,
        },
        estimator: {
          learnedEdges: dataSync.getEstimator().learnedEdgeCount,
        },
        headways: {
          routesWithData: dataSync.getHeadways().size,
        },
        meta,
      };
    },
  );
}
