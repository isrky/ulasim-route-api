import type { FastifyInstance } from 'fastify';
import { NearbyStationsQuerySchema, type NearbyStationsQuery } from '../schemas/stations.schema.js';
import type { DataSyncService } from '../../services/data-sync.js';
import { DataNotReadyError } from '../../utils/errors.js';

export async function stationRoutes(
  fastify: FastifyInstance,
  opts: { dataSync: DataSyncService },
): Promise<void> {
  const { dataSync } = opts;

  fastify.get<{ Querystring: NearbyStationsQuery }>(
    '/api/stations/nearby',
    {
      schema: {
        tags: ['stations'],
        summary: 'Find nearby stations',
        querystring: NearbyStationsQuerySchema,
      },
    },
    async (request, _reply) => {
      if (!dataSync.isReady()) throw new DataNotReadyError();

      const { lat, lng, radius = 500 } = request.query;
      const spatial = dataSync.getSpatialIndex();
      const graph = dataSync.getGraph()!;

      const nearby = spatial.findNearby({ lat, lng }, radius);

      const stations = nearby.map((s) => ({
        stationId: s.stationId,
        stationName: s.stationName,
        lat: s.lat,
        lng: s.lng,
        distanceMeters: s.distanceMeters,
        routes: graph.getRoutesForStop(s.stationId),
      }));

      return { stations };
    },
  );

  fastify.get(
    '/api/stations/all',
    {
      schema: {
        tags: ['stations'],
        summary: 'Get all stations with their routes',
      },
    },
    async (_request, _reply) => {
      if (!dataSync.isReady()) throw new DataNotReadyError();

      const graph = dataSync.getGraph()!;
      const stations: Array<{
        stationId: number;
        stationName: string;
        lat: number;
        lng: number;
        routes: string[];
      }> = [];

      for (const [, stop] of graph.allStops) {
        stations.push({
          stationId: stop.stationId,
          stationName: stop.stationName,
          lat: stop.lat,
          lng: stop.lng,
          routes: graph.getRoutesForStop(stop.stationId),
        });
      }

      stations.sort((a, b) => a.stationName.localeCompare(b.stationName, 'tr'));
      return { stations, total: stations.length };
    },
  );
}
