import type { TransitGraph } from '../graph/transit-graph.js';
import type { TravelTimeEstimator } from '../estimator/travel-time-estimator.js';
import type { RaptorQuery, Journey, BagLabel } from './types.js';
import { addToBag } from './types.js';
import { ResultBuilder } from './result-builder.js';
import { getConfig } from '../../config/index.js';
import { getLogger } from '../../utils/logger.js';

const INFINITY_TIME = Number.MAX_SAFE_INTEGER;

export class RaptorRouter {
  private graph: TransitGraph;
  private headways: Map<string, number>;

  constructor(
    graph: TransitGraph,
    _estimator: TravelTimeEstimator,
    headways?: Map<string, number>,
  ) {
    this.graph = graph;
    this.headways = headways ?? new Map();
  }

  updateGraph(graph: TransitGraph): void {
    this.graph = graph;
  }

  setHeadways(headways: Map<string, number>): void {
    this.headways = headways;
  }

  private getWaitingTime(lineCode: string): number {
    const config = getConfig();
    const headway = this.headways.get(lineCode);
    const effectiveHeadway = headway ?? config.DEFAULT_HEADWAY_S;
    return Math.round(effectiveHeadway / 2);
  }

  route(query: RaptorQuery): Journey[] {
    const log = getLogger();
    const config = getConfig();
    const { sourceStops, targetStops, departureTimeSeconds, maxTransfers } = query;

    const K = maxTransfers + 1;
    const maxBagSize = config.MAX_BAG_SIZE;

    const bags = new Map<number, BagLabel[]>();

    const targetSet = new Set(targetStops.map((t) => t.stationId));
    let bestTargetArrival = INFINITY_TIME;

    for (const src of sourceStops) {
      const arrTime = departureTimeSeconds + src.walkingSeconds;
      const label: BagLabel = {
        arrivalTime: arrTime,
        boardedRoute: null,
        boardedAtStop: null,
        previousLabel: null,
        legType: 'initial',
        round: 0,
        stopId: src.stationId,
        waitingSeconds: 0,
      };
      addToBag(bags, src.stationId, label, maxBagSize);
    }

    let markedStops = new Set(sourceStops.map((s) => s.stationId));

    for (let k = 1; k <= K; k++) {
      const routesToScan = new Map<string, Set<number>>();

      for (const stopId of markedStops) {
        const routeCodes = this.graph.getRoutesForStop(stopId);
        for (const rc of routeCodes) {
          let stops = routesToScan.get(rc);
          if (!stops) {
            stops = new Set();
            routesToScan.set(rc, stops);
          }
          stops.add(stopId);
        }
      }

      const newMarked = new Set<number>();

      for (const [lineCode, markedOnRoute] of routesToScan) {
        const route = this.graph.getRoute(lineCode);
        if (!route) continue;

        const waitTime = this.getWaitingTime(lineCode);

        const boardings: Array<{
          stopId: number;
          boardTime: number;
          waitSec: number;
          sourceLabel: BagLabel;
        }> = [];

        for (const stop of route.stops) {
          if (markedOnRoute.has(stop.stationId)) {
            const bag = bags.get(stop.stationId);
            if (bag) {
              for (const label of bag) {
                if (label.round <= k - 1) {
                  boardings.push({
                    stopId: stop.stationId,
                    boardTime: label.arrivalTime + waitTime,
                    waitSec: waitTime,
                    sourceLabel: label,
                  });
                }
              }
            }
          }
        }

        for (const boarding of boardings) {
          const boardIdx = this.graph.getStopIndexInRoute(lineCode, boarding.stopId);
          if (boardIdx === undefined) continue;

          const boardCumulative = route.stops[boardIdx]!.cumulativeTravelSeconds;

          for (let si = boardIdx + 1; si < route.stops.length; si++) {
            const stop = route.stops[si]!;
            const travelSecs = stop.cumulativeTravelSeconds - boardCumulative;
            const arrTime = boarding.boardTime + travelSecs;

            if (arrTime >= bestTargetArrival) continue;

            const currentBest = this.bestArrivalAt(bags, stop.stationId);
            if (arrTime >= currentBest && !targetSet.has(stop.stationId)) continue;

            const newLabel: BagLabel = {
              arrivalTime: arrTime,
              boardedRoute: lineCode,
              boardedAtStop: boarding.stopId,
              previousLabel: boarding.sourceLabel,
              legType: 'bus',
              round: k,
              stopId: stop.stationId,
              waitingSeconds: boarding.waitSec,
            };

            const added = addToBag(bags, stop.stationId, newLabel, maxBagSize);
            if (added) {
              newMarked.add(stop.stationId);

              if (targetSet.has(stop.stationId)) {
                for (const tgt of targetStops) {
                  if (tgt.stationId === stop.stationId) {
                    const totalArr = arrTime + tgt.walkingSeconds;
                    if (totalArr < bestTargetArrival) {
                      bestTargetArrival = totalArr;
                    }
                  }
                }
              }
            }
          }
        }
      }

      const transferMarked = new Set<number>();

      for (const stopId of newMarked) {
        const transfers = this.graph.getTransfers(stopId);
        const bag = bags.get(stopId);
        if (!bag) continue;

        for (const label of bag) {
          if (label.round !== k) continue;

          for (const tr of transfers) {
            const newArr = label.arrivalTime + tr.walkingSeconds;

            if (newArr >= bestTargetArrival) continue;

            const newLabel: BagLabel = {
              arrivalTime: newArr,
              boardedRoute: null,
              boardedAtStop: null,
              previousLabel: label,
              legType: 'walk',
              round: k,
              stopId: tr.toStationId,
              waitingSeconds: 0,
            };

            const added = addToBag(bags, tr.toStationId, newLabel, maxBagSize);
            if (added) {
              transferMarked.add(tr.toStationId);

              if (targetSet.has(tr.toStationId)) {
                for (const tgt of targetStops) {
                  if (tgt.stationId === tr.toStationId) {
                    const totalArr = newArr + tgt.walkingSeconds;
                    if (totalArr < bestTargetArrival) {
                      bestTargetArrival = totalArr;
                    }
                  }
                }
              }
            }
          }
        }
      }

      for (const s of transferMarked) {
        newMarked.add(s);
      }

      markedStops = newMarked;

      if (markedStops.size === 0) {
        log.debug({ round: k }, 'McRAPTOR: no new stops marked, early exit');
        break;
      }
    }

    const builder = new ResultBuilder(this.graph);
    const journeys = builder.buildJourneys(bags, query);

    log.info(
      { journeyCount: journeys.length, rounds: K },
      'McRAPTOR routing complete',
    );

    return journeys;
  }

  private bestArrivalAt(bags: Map<number, BagLabel[]>, stopId: number): number {
    const bag = bags.get(stopId);
    if (!bag || bag.length === 0) return INFINITY_TIME;
    return bag[0]!.arrivalTime;
  }
}
