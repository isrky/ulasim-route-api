import type { FastifyInstance } from 'fastify';
import { RouteRequestSchema, type RouteRequest } from '../schemas/route.schema.js';
import type { DataSyncService } from '../../services/data-sync.js';
import { RaptorRouter } from '../../core/raptor/raptor.js';
import type { SourceStop, TargetStop, Leg, Journey } from '../../core/raptor/types.js';
import { DataNotReadyError, RouteNotFoundError, ValidationError } from '../../utils/errors.js';
import { walkingTimeSeconds, haversineDistance } from '../../core/spatial/haversine.js';
import { getConfig } from '../../config/index.js';
import { timeOfDaySeconds, formatSecondsAsHHMM, parseSureString } from '../../utils/time.js';
import type { BusArrival } from '../../types/denizli-api.js';
import type { TransitGraph } from '../../core/graph/transit-graph.js';
import { getLogger } from '../../utils/logger.js';

interface LiveArrivalInfo {
  lineCode: string;
  lineName: string;
  plate: string;
  remainingStops: number;
  estimatedArrivalSeconds: number;
  isScheduled: boolean;
}

async function fetchLiveArrivals(
  dataSync: DataSyncService,
  stationId: number,
  lineCode: string,
): Promise<LiveArrivalInfo[]> {
  const log = getLogger();
  try {
    const cache = dataSync.getCacheService();
    const cacheKey = `bus_arrivals:${stationId}:${lineCode}`;
    const cached = await cache.getJSON<BusArrival[]>(cacheKey);

    let arrivals: BusArrival[];
    if (cached) {
      arrivals = cached;
    } else {
      const api = dataSync.getApiClient();
      const response = await api.getBusDataForStation(stationId, lineCode);
      arrivals = response.busList;
      await cache.setJSON(cacheKey, arrivals, 30);
    }

    return arrivals.map((a) => ({
      lineCode: a.hatno,
      lineName: a.hatadi,
      plate: a.plaka,
      remainingStops: parseInt(a.kalanduraksayisi, 10),
      estimatedArrivalSeconds: parseSureString(a.sure),
      isScheduled: a.plaka === 'EnYakinKalkis',
    }));
  } catch (err) {
    log.warn({ stationId, lineCode, error: String(err) }, 'Failed to fetch live arrivals');
    return [];
  }
}

interface GroupedAlternative {
  lineCodes: string[];
  alightAt: string;
  alightStationId: number;
  distanceToTargetMeters: number;
}

interface TransferAlternative {
  afterLegIndex: number;
  transferStopName: string;
  originalLine: string;
  alternatives: GroupedAlternative[];
}

function lineVariants(code: string | null): string[] {
  if (!code) return [];
  const base = code.replace(/D$/, '');
  return [code, base, base + 'D'];
}

function buildTransferAlternatives(
  journey: Journey,
  graph: TransitGraph,
  destination: { lat: number; lng: number },
): TransferAlternative[] {
  const config = getConfig();
  const maxWalkM = config.MAX_WALKING_DISTANCE_M;
  const result: TransferAlternative[] = [];

  for (let i = 0; i < journey.legs.length; i++) {
    const busLeg = journey.legs[i]!;
    if (busLeg.type !== 'bus' || busLeg.toStationId === null) continue;

    let nextBusLeg: Leg | null = null;
    for (let j = i + 1; j < journey.legs.length; j++) {
      if (journey.legs[j]!.type === 'bus') {
        nextBusLeg = journey.legs[j]!;
        break;
      }
    }
    if (!nextBusLeg || nextBusLeg.lineCode === null) continue;

    const targetPoint = nextBusLeg.toStationId !== null
      ? { lat: nextBusLeg.toLat, lng: nextBusLeg.toLng }
      : destination;

    const transferStopId = busLeg.toStationId;
    const transferStop = graph.getStop(transferStopId);

    const candidateStopIds = new Set<number>([transferStopId]);
    for (const edge of graph.getTransfers(transferStopId)) {
      candidateStopIds.add(edge.toStationId);
    }

    const excludeLines = new Set<string>();
    for (const v of lineVariants(busLeg.lineCode)) excludeLines.add(v);
    for (const v of lineVariants(nextBusLeg.lineCode)) excludeLines.add(v);

    const candidateLines = new Set<string>();
    for (const sid of candidateStopIds) {
      for (const rc of graph.getRoutesForStop(sid)) {
        if (!excludeLines.has(rc)) candidateLines.add(rc);
      }
    }

    const rawAlts: Array<{
      lineCode: string;
      alightAt: string;
      alightStationId: number;
      distanceToTargetMeters: number;
    }> = [];

    for (const lineCode of candidateLines) {
      const route = graph.getRoute(lineCode);
      if (!route) continue;

      let boardIdx = -1;
      for (const sid of candidateStopIds) {
        const idx = graph.getStopIndexInRoute(lineCode, sid);
        if (idx !== undefined) {
          if (boardIdx === -1 || idx < boardIdx) boardIdx = idx;
        }
      }
      if (boardIdx === -1) continue;

      let bestDist = Infinity;
      let bestStop: { stationId: number; stationName: string } | null = null;

      for (let si = boardIdx + 1; si < route.stops.length; si++) {
        const stop = route.stops[si]!;
        const dist = haversineDistance(
          { lat: stop.lat, lng: stop.lng },
          targetPoint,
        );
        if (dist < bestDist) {
          bestDist = dist;
          const stopNode = graph.getStop(stop.stationId);
          bestStop = {
            stationId: stop.stationId,
            stationName: stopNode?.stationName ?? `Stop ${stop.stationId}`,
          };
        }
      }

      if (bestStop && bestDist <= maxWalkM) {
        rawAlts.push({
          lineCode,
          alightAt: bestStop.stationName,
          alightStationId: bestStop.stationId,
          distanceToTargetMeters: Math.round(bestDist),
        });
      }
    }

    if (rawAlts.length === 0) continue;

    const dedupMap = new Map<string, typeof rawAlts[number]>();
    for (const alt of rawAlts) {
      const base = alt.lineCode.replace(/D$/, '');
      const existing = dedupMap.get(base);
      if (!existing || alt.distanceToTargetMeters < existing.distanceToTargetMeters) {
        dedupMap.set(base, alt);
      }
    }
    let filtered = Array.from(dedupMap.values());

    const hasExact = filtered.some((a) => a.distanceToTargetMeters <= 100);
    if (hasExact) {
      filtered = filtered.filter((a) => a.distanceToTargetMeters <= 100);
    }

    filtered.sort((a, b) => a.distanceToTargetMeters - b.distanceToTargetMeters);

    const groups = new Map<number, GroupedAlternative>();
    for (const alt of filtered) {
      const existing = groups.get(alt.alightStationId);
      if (existing) {
        existing.lineCodes.push(alt.lineCode);
      } else {
        groups.set(alt.alightStationId, {
          lineCodes: [alt.lineCode],
          alightAt: alt.alightAt,
          alightStationId: alt.alightStationId,
          distanceToTargetMeters: alt.distanceToTargetMeters,
        });
      }
    }

    const alternatives = Array.from(groups.values());
    alternatives.sort((a, b) => a.distanceToTargetMeters - b.distanceToTargetMeters);

    if (alternatives.length === 0) continue;

    result.push({
      afterLegIndex: i,
      transferStopName: transferStop?.stationName ?? 'Unknown',
      originalLine: nextBusLeg.lineCode!,
      alternatives: alternatives.slice(0, 8),
    });
  }

  return result;
}

export async function routeRoutes(
  fastify: FastifyInstance,
  opts: { dataSync: DataSyncService },
): Promise<void> {
  const { dataSync } = opts;

  fastify.post<{ Body: RouteRequest }>(
    '/api/route',
    {
      schema: {
        tags: ['routing'],
        summary: 'Calculate transit route between two points',
        body: RouteRequestSchema,
      },
    },
    async (request, _reply) => {
      if (!dataSync.isReady()) throw new DataNotReadyError();

      const config = getConfig();
      const { origin, destination, maxTransfers, maxWalkingDistance } = request.body;

      const walkDist = maxWalkingDistance ?? config.MAX_WALKING_DISTANCE_M;
      const transfers = maxTransfers ?? config.MAX_TRANSFERS;

      const spatial = dataSync.getSpatialIndex();
      const graph = dataSync.getGraph()!;
      const estimator = dataSync.getEstimator();

      const originStops = spatial.findNearby(origin, walkDist);
      if (originStops.length === 0) {
        throw new ValidationError(
          `No transit stops found within ${walkDist}m of origin. Try increasing maxWalkingDistance.`,
        );
      }

      const destStops = spatial.findNearby(destination, walkDist);
      if (destStops.length === 0) {
        throw new ValidationError(
          `No transit stops found within ${walkDist}m of destination. Try increasing maxWalkingDistance.`,
        );
      }

      const departureTime = request.body.departureTime
        ? timeOfDaySeconds(new Date(request.body.departureTime))
        : timeOfDaySeconds();

      const sourceStops: SourceStop[] = originStops.map((s) => ({
        stationId: s.stationId,
        walkingSeconds: walkingTimeSeconds(s.distanceMeters, config.WALKING_SPEED_KMH),
        walkingMeters: s.distanceMeters,
      }));

      const targetStops: TargetStop[] = destStops.map((s) => ({
        stationId: s.stationId,
        walkingSeconds: walkingTimeSeconds(s.distanceMeters, config.WALKING_SPEED_KMH),
        walkingMeters: s.distanceMeters,
      }));

      const headways = dataSync.getHeadways();
      const router = new RaptorRouter(graph, estimator, headways);
      const journeys = router.route({
        sourceStops,
        targetStops,
        departureTimeSeconds: departureTime,
        maxTransfers: transfers,
      });

      if (journeys.length === 0) {
        throw new RouteNotFoundError();
      }

      const enrichedJourneys = await Promise.all(
        journeys.map(async (journey) => {
          const transferAlts = buildTransferAlternatives(journey, graph, destination);

          const busLegs = journey.legs.filter(
            (l): l is Leg & { lineCode: string; fromStationId: number } =>
              l.type === 'bus' && l.lineCode !== null && l.fromStationId !== null,
          );

          const liveDataMap = new Map<string, LiveArrivalInfo[]>();

          await Promise.all(
            busLegs.map(async (leg) => {
              const key = `${leg.fromStationId}:${leg.lineCode}`;
              if (!liveDataMap.has(key)) {
                const arrivals = await fetchLiveArrivals(
                  dataSync,
                  leg.fromStationId,
                  leg.lineCode,
                );
                liveDataMap.set(key, arrivals);
              }
            }),
          );

          const legs = journey.legs.map((leg) => {
            const baseLeg = {
              type: leg.type,
              from: {
                stationId: leg.fromStationId ?? undefined,
                stationName: leg.fromStationName,
                lat: leg.fromLat || origin.lat,
                lng: leg.fromLng || origin.lng,
              },
              to: {
                stationId: leg.toStationId ?? undefined,
                stationName: leg.toStationName,
                lat: leg.toLat || destination.lat,
                lng: leg.toLng || destination.lng,
              },
              durationSeconds: leg.durationSeconds,
              distanceMeters: leg.distanceMeters || undefined,
              lineCode: leg.lineCode ?? undefined,
              lineName: leg.lineName ?? undefined,
              stopCount: leg.stopCount || undefined,
              departureTime: formatSecondsAsHHMM(leg.departureTimeSeconds),
              arrivalTime: formatSecondsAsHHMM(leg.arrivalTimeSeconds),
              liveInfo: undefined as
                | {
                    nextBus: {
                      plate: string;
                      estimatedArrivalSeconds: number;
                      remainingStops: number;
                      isScheduled: boolean;
                    } | null;
                    alternativeBuses: Array<{
                      plate: string;
                      estimatedArrivalSeconds: number;
                      remainingStops: number;
                      isScheduled: boolean;
                    }>;
                  }
                | undefined,
            };

            if (
              leg.type === 'bus' &&
              leg.lineCode !== null &&
              leg.fromStationId !== null
            ) {
              const key = `${leg.fromStationId}:${leg.lineCode}`;
              const arrivals = liveDataMap.get(key) ?? [];
              const matching = arrivals.filter((a) => a.lineCode === leg.lineCode);

              if (matching.length > 0) {
                const [next, ...rest] = matching;
                baseLeg.liveInfo = {
                  nextBus: next
                    ? {
                        plate: next.plate,
                        estimatedArrivalSeconds: next.estimatedArrivalSeconds,
                        remainingStops: next.remainingStops,
                        isScheduled: next.isScheduled,
                      }
                    : null,
                  alternativeBuses: rest.slice(0, 3).map((a) => ({
                    plate: a.plate,
                    estimatedArrivalSeconds: a.estimatedArrivalSeconds,
                    remainingStops: a.remainingStops,
                    isScheduled: a.isScheduled,
                  })),
                };
              }
            }

            return baseLeg;
          });

          return {
            totalDurationSeconds: journey.totalDurationSeconds,
            totalWalkingSeconds: journey.totalWalkingSeconds,
            totalWalkingMeters: journey.totalWalkingMeters,
            transferCount: journey.transferCount,
            departureTime: formatSecondsAsHHMM(journey.departureTimeSeconds),
            arrivalTime: formatSecondsAsHHMM(journey.arrivalTimeSeconds),
            legs,
            transferAlternatives: transferAlts,
          };
        }),
      );

      return {
        journeys: enrichedJourneys,
        origin,
        destination,
      };
    },
  );
}
