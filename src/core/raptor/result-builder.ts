import type { TransitGraph } from '../graph/transit-graph.js';
import type { RaptorQuery, Journey, Leg, BagLabel } from './types.js';
import { getConfig } from '../../config/index.js';

export class ResultBuilder {
  constructor(private graph: TransitGraph) {}

  buildJourneys(
    bags: Map<number, BagLabel[]>,
    query: RaptorQuery,
  ): Journey[] {
    const config = getConfig();
    const journeys: Journey[] = [];
    const seen = new Set<string>();

    for (const target of query.targetStops) {
      const bag = bags.get(target.stationId);
      if (!bag) continue;

      for (const label of bag) {
        const arrivalAtDest = label.arrivalTime + target.walkingSeconds;
        const legs = this.reconstructFromLabel(label, query);
        if (legs.length === 0) continue;

        if (target.walkingSeconds > 0) {
          const destStop = this.graph.getStop(target.stationId);
          legs.push({
            type: 'walk',
            fromStationId: target.stationId,
            fromStationName: destStop?.stationName ?? 'Unknown',
            fromLat: destStop?.lat ?? 0,
            fromLng: destStop?.lng ?? 0,
            toStationId: null,
            toStationName: 'Destination',
            toLat: 0,
            toLng: 0,
            durationSeconds: target.walkingSeconds,
            distanceMeters: target.walkingMeters,
            lineCode: null,
            lineName: null,
            stopCount: 0,
            departureTimeSeconds: label.arrivalTime,
            arrivalTimeSeconds: arrivalAtDest,
          });
        }

        const mergedLegs = mergeConsecutiveWalks(legs);

        const signature = mergedLegs
          .filter((l) => l.type === 'bus')
          .map((l) => `${l.lineCode}:${l.fromStationId}->${l.toStationId}`)
          .join('|');

        if (seen.has(signature)) continue;
        seen.add(signature);

        const transferCount = mergedLegs.filter((l) => l.type === 'bus').length - 1;
        const totalWalkingSeconds = mergedLegs
          .filter((l) => l.type === 'walk')
          .reduce((sum, l) => sum + l.durationSeconds, 0);
        const totalWalkingMeters = mergedLegs
          .filter((l) => l.type === 'walk')
          .reduce((sum, l) => sum + l.distanceMeters, 0);

        journeys.push({
          totalDurationSeconds: arrivalAtDest - query.departureTimeSeconds,
          totalWalkingSeconds,
          totalWalkingMeters,
          transferCount: Math.max(0, transferCount),
          departureTimeSeconds: query.departureTimeSeconds,
          arrivalTimeSeconds: arrivalAtDest,
          legs: mergedLegs,
        });
      }
    }

    return this.filterPareto(journeys, config.MAX_JOURNEY_RESULTS);
  }

  private reconstructFromLabel(endLabel: BagLabel, query: RaptorQuery): Leg[] {
    const legs: Leg[] = [];
    let current: BagLabel | null = endLabel;
    const maxIter = 50;
    let iter = 0;

    while (current !== null && iter++ < maxIter) {
      if (current.legType === 'initial') {
        const srcInfo = query.sourceStops.find((s) => s.stationId === current!.stopId);
        if (srcInfo && srcInfo.walkingSeconds > 0) {
          const stop = this.graph.getStop(current.stopId);
          legs.unshift({
            type: 'walk',
            fromStationId: null,
            fromStationName: 'Origin',
            fromLat: 0,
            fromLng: 0,
            toStationId: current.stopId,
            toStationName: stop?.stationName ?? 'Unknown',
            toLat: stop?.lat ?? 0,
            toLng: stop?.lng ?? 0,
            durationSeconds: srcInfo.walkingSeconds,
            distanceMeters: srcInfo.walkingMeters,
            lineCode: null,
            lineName: null,
            stopCount: 0,
            departureTimeSeconds: query.departureTimeSeconds,
            arrivalTimeSeconds: query.departureTimeSeconds + srcInfo.walkingSeconds,
          });
        }
        break;
      }

      if (current.legType === 'bus' && current.boardedRoute && current.boardedAtStop !== null) {
        const route = this.graph.getRoute(current.boardedRoute);
        const fromStop = this.graph.getStop(current.boardedAtStop);
        const toStop = this.graph.getStop(current.stopId);

        let stopCount = 0;
        if (route) {
          const fromIdx = this.graph.getStopIndexInRoute(current.boardedRoute, current.boardedAtStop);
          const toIdx = this.graph.getStopIndexInRoute(current.boardedRoute, current.stopId);
          if (fromIdx !== undefined && toIdx !== undefined) {
            stopCount = toIdx - fromIdx;
          }
        }

        const boardTime = current.previousLabel?.arrivalTime ?? current.arrivalTime;

        legs.unshift({
          type: 'bus',
          fromStationId: current.boardedAtStop,
          fromStationName: fromStop?.stationName ?? 'Unknown',
          fromLat: fromStop?.lat ?? 0,
          fromLng: fromStop?.lng ?? 0,
          toStationId: current.stopId,
          toStationName: toStop?.stationName ?? 'Unknown',
          toLat: toStop?.lat ?? 0,
          toLng: toStop?.lng ?? 0,
          durationSeconds: current.arrivalTime - boardTime,
          distanceMeters: 0,
          lineCode: current.boardedRoute,
          lineName: route?.lineName ?? current.boardedRoute,
          stopCount,
          departureTimeSeconds: boardTime,
          arrivalTimeSeconds: current.arrivalTime,
        });

        current = current.previousLabel;
        continue;
      }

      if (current.legType === 'walk' && current.previousLabel !== null) {
        const prev = current.previousLabel;
        const fromStop = this.graph.getStop(prev.stopId);
        const toStop = this.graph.getStop(current.stopId);

        const walkSecs = current.arrivalTime - prev.arrivalTime;

        const transfers = this.graph.getTransfers(prev.stopId);
        const transfer = transfers.find((t) => t.toStationId === current!.stopId);
        const walkMeters = transfer?.walkingMeters ?? 0;

        legs.unshift({
          type: 'walk',
          fromStationId: prev.stopId,
          fromStationName: fromStop?.stationName ?? 'Unknown',
          fromLat: fromStop?.lat ?? 0,
          fromLng: fromStop?.lng ?? 0,
          toStationId: current.stopId,
          toStationName: toStop?.stationName ?? 'Unknown',
          toLat: toStop?.lat ?? 0,
          toLng: toStop?.lng ?? 0,
          durationSeconds: walkSecs,
          distanceMeters: walkMeters,
          lineCode: null,
          lineName: null,
          stopCount: 0,
          departureTimeSeconds: prev.arrivalTime,
          arrivalTimeSeconds: current.arrivalTime,
        });

        current = current.previousLabel;
        continue;
      }

      break;
    }

    return legs;
  }

  private filterPareto(journeys: Journey[], maxResults: number): Journey[] {
    if (journeys.length <= 1) return journeys;

    journeys.sort((a, b) => a.totalDurationSeconds - b.totalDurationSeconds);

    const pareto: Journey[] = [];

    for (const j of journeys) {
      const dominated = pareto.some(
        (p) =>
          p.totalDurationSeconds <= j.totalDurationSeconds &&
          p.transferCount <= j.transferCount &&
          p.totalWalkingSeconds <= j.totalWalkingSeconds &&
          (p.totalDurationSeconds < j.totalDurationSeconds ||
            p.transferCount < j.transferCount ||
            p.totalWalkingSeconds < j.totalWalkingSeconds),
      );

      if (!dominated) {
        pareto.push(j);
      }
    }

    return pareto.slice(0, maxResults);
  }
}

function mergeConsecutiveWalks(legs: Leg[]): Leg[] {
  if (legs.length <= 1) return legs;

  const merged: Leg[] = [];
  for (const leg of legs) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === 'walk' && leg.type === 'walk') {
      prev.toStationId = leg.toStationId;
      prev.toStationName = leg.toStationName;
      prev.toLat = leg.toLat;
      prev.toLng = leg.toLng;
      prev.durationSeconds += leg.durationSeconds;
      prev.distanceMeters += leg.distanceMeters;
      prev.arrivalTimeSeconds = leg.arrivalTimeSeconds;
    } else {
      merged.push({ ...leg });
    }
  }
  return merged;
}
