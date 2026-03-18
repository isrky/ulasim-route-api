import type { RouteInfo, StationInfo, RouteStationsResponse } from '../../types/denizli-api.js';
import type { StopNode, StopOnRoute, TransferEdge } from './types.js';
import { TransitGraph } from './transit-graph.js';
import type { TravelTimeEstimator } from '../estimator/travel-time-estimator.js';
import { haversineDistance, walkingTimeSeconds } from '../spatial/haversine.js';
import { getConfig } from '../../config/index.js';
import { getLogger } from '../../utils/logger.js';
import { isRoutableRoute } from '../../utils/route-filter.js';
import type { WalkingService } from '../../services/walking.js';

const SAME_NAME_TRANSFER_SECONDS = 60;
const SAME_NAME_TRANSFER_METERS = 50;

export class GraphBuilder {
  private estimator: TravelTimeEstimator;
  private walkingService?: WalkingService;

  constructor(estimator: TravelTimeEstimator, walkingService?: WalkingService) {
    this.estimator = estimator;
    this.walkingService = walkingService;
  }

  async build(
    allRoutes: RouteInfo[],
    allStations: StationInfo[],
    routeStationsMap: Map<string, RouteStationsResponse>,
  ): Promise<TransitGraph> {
    const log = getLogger();
    const graph = new TransitGraph();

    for (const station of allStations) {
      if (!station.isActive) continue;

      const lat = parseFloat(station.latitude);
      const lng = parseFloat(station.longitude);
      if (isNaN(lat) || isNaN(lng)) continue;

      graph.setStop({
        stationId: station.stationId,
        stationName: station.stationName,
        lat,
        lng,
      });
    }

    log.info({ stopCount: graph.stopCount }, 'Stops loaded into graph');

    let skippedRoutes = 0;
    for (const route of allRoutes) {
      if (!isRoutableRoute(route.lineCode)) {
        skippedRoutes++;
        continue;
      }

      const stationsData = routeStationsMap.get(route.lineCode);
      if (!stationsData || stationsData.stations.length === 0) continue;

      const stops: StopOnRoute[] = [];
      let cumulativeSeconds = 0;

      for (let i = 0; i < stationsData.stations.length; i++) {
        const rs = stationsData.stations[i]!;
        const lat = parseFloat(rs.latitude);
        const lng = parseFloat(rs.longitude);
        if (isNaN(lat) || isNaN(lng)) continue;

        if (i > 0) {
          const prev = stops[stops.length - 1]!;
          cumulativeSeconds += this.estimator.estimateBusTravelSeconds(
            { lat: prev.lat, lng: prev.lng },
            { lat, lng },
            route.lineCode,
          );
        }

        stops.push({
          stationId: rs.stationId,
          sequence: rs.sequence,
          lat,
          lng,
          cumulativeTravelSeconds: cumulativeSeconds,
        });
      }

      graph.setRoute({
        lineCode: route.lineCode,
        lineName: route.lineName,
        stops,
      });
    }

    log.info(
      { routeCount: graph.routeCount, skippedRoutes },
      'Routes loaded into graph (night + supplementary excluded)',
    );

    await this.buildTransferEdges(graph);

    log.info({ transferEdges: graph.transferEdgeCount }, 'Transfer edges built');

    return graph;
  }

  private async buildTransferEdges(graph: TransitGraph): Promise<void> {
    const config = getConfig();
    const maxWalkingM = config.MAX_WALKING_DISTANCE_M;
    const walkingSpeedKmh = config.WALKING_SPEED_KMH;

    const stopsArray = Array.from(graph.allStops.values());
    const nameIndex = new Map<string, StopNode[]>();

    for (const stop of stopsArray) {
      let list = nameIndex.get(stop.stationName);
      if (!list) {
        list = [];
        nameIndex.set(stop.stationName, list);
      }
      list.push(stop);
    }

    const walkingPairs: Array<{
      fromStop: StopNode;
      toStop: StopNode;
      haversineDist: number;
    }> = [];

    for (const stop of stopsArray) {
      const transfers: TransferEdge[] = [];
      const added = new Set<number>();

      const sameNameStops = nameIndex.get(stop.stationName);
      if (sameNameStops) {
        for (const peer of sameNameStops) {
          if (peer.stationId === stop.stationId) continue;
          if (added.has(peer.stationId)) continue;

          transfers.push({
            fromStationId: stop.stationId,
            toStationId: peer.stationId,
            walkingSeconds: SAME_NAME_TRANSFER_SECONDS,
            walkingMeters: SAME_NAME_TRANSFER_METERS,
          });
          added.add(peer.stationId);
        }
      }

      for (const other of stopsArray) {
        if (other.stationId === stop.stationId) continue;
        if (added.has(other.stationId)) continue;

        const dist = haversineDistance(
          { lat: stop.lat, lng: stop.lng },
          { lat: other.lat, lng: other.lng },
        );

        if (dist <= maxWalkingM) {
          if (this.walkingService) {
            walkingPairs.push({ fromStop: stop, toStop: other, haversineDist: dist });
          } else {
            transfers.push({
              fromStationId: stop.stationId,
              toStationId: other.stationId,
              walkingSeconds: walkingTimeSeconds(dist, walkingSpeedKmh),
              walkingMeters: Math.round(dist),
            });
          }
          added.add(other.stationId);
        }
      }

      if (transfers.length > 0) {
        graph.setTransfers(stop.stationId, transfers);
      }
    }

    if (this.walkingService && walkingPairs.length > 0) {
      await this.resolveWalkingTransfers(graph, walkingPairs, walkingSpeedKmh);
    }
  }

  private async resolveWalkingTransfers(
    graph: TransitGraph,
    pairs: Array<{ fromStop: StopNode; toStop: StopNode; haversineDist: number }>,
    fallbackSpeedKmh: number,
  ): Promise<void> {
    const log = getLogger();
    const BATCH = 50;
    const byFrom = new Map<number, TransferEdge[]>();

    for (let i = 0; i < pairs.length; i += BATCH) {
      const batch = pairs.slice(i, i + BATCH);

      const results = await Promise.allSettled(
        batch.map(async (p) => {
          const route = await this.walkingService!.getWalkingRoute(
            { lat: p.fromStop.lat, lng: p.fromStop.lng },
            { lat: p.toStop.lat, lng: p.toStop.lng },
          );
          return { pair: p, route };
        }),
      );

      for (const result of results) {
        let edge: TransferEdge;

        if (result.status === 'fulfilled') {
          edge = {
            fromStationId: result.value.pair.fromStop.stationId,
            toStationId: result.value.pair.toStop.stationId,
            walkingSeconds: result.value.route.durationSeconds,
            walkingMeters: result.value.route.distanceMeters,
          };
        } else {
          const p = (result.reason as { pair: typeof pairs[number] })?.pair ?? pairs[i];
          if (!p) continue;
          edge = {
            fromStationId: p.fromStop.stationId,
            toStationId: p.toStop.stationId,
            walkingSeconds: walkingTimeSeconds(p.haversineDist, fallbackSpeedKmh),
            walkingMeters: Math.round(p.haversineDist),
          };
        }

        let list = byFrom.get(edge.fromStationId);
        if (!list) {
          list = [];
          byFrom.set(edge.fromStationId, list);
        }
        list.push(edge);
      }
    }

    for (const [stopId, newEdges] of byFrom) {
      const existing = graph.getTransfers(stopId);
      graph.setTransfers(stopId, [...existing, ...newEdges]);
    }

    log.info(
      { walkingTransfers: pairs.length },
      'Walking transfers resolved via GraphHopper',
    );
  }
}
