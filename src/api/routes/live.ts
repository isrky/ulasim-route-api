import type { FastifyInstance } from 'fastify';
import { LiveDataParamsSchema, type LiveDataParams } from '../schemas/live.schema.js';
import type { DataSyncService } from '../../services/data-sync.js';
import type { LiveBusData } from '../../types/denizli-api.js';

export async function liveRoutes(
  fastify: FastifyInstance,
  opts: { dataSync: DataSyncService },
): Promise<void> {
  const { dataSync } = opts;

  fastify.get<{ Params: LiveDataParams }>(
    '/api/live/:lineCode',
    {
      schema: {
        tags: ['live'],
        summary: 'Get live bus positions for a route',
        params: LiveDataParamsSchema,
      },
    },
    async (request, _reply) => {
      const { lineCode } = request.params;
      const cache = dataSync.getCacheService();

      let busData = await cache.getJSON<LiveBusData[]>(`live:${lineCode}`);

      if (!busData) {
        const api = dataSync.getApiClient();
        busData = await api.getLiveData(lineCode);
        await cache.setJSON(`live:${lineCode}`, busData, 30);
      }

      const buses = busData.map((b) => ({
        plate: b.plate,
        lat: parseFloat(b.latitude),
        lng: parseFloat(b.longitude),
        speed: parseFloat(b.speed.replace(',', '.')),
        direction: parseInt(b.direction, 10),
        lastUpdate: b.editDate,
        routeCode: b.routeCode,
        currentStopId: b.stopId,
        ignition: b.ignition,
      }));

      return { buses, lineCode };
    },
  );
}
