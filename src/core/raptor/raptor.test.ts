import { describe, it, expect, beforeAll } from 'vitest';
import { RaptorRouter } from './raptor.js';
import { TransitGraph } from '../graph/transit-graph.js';
import { TravelTimeEstimator } from '../estimator/travel-time-estimator.js';
import { loadConfig } from '../../config/index.js';

beforeAll(() => {
  process.env['DEFAULT_BUS_SPEED_KMH'] = '18';
  process.env['OUTER_BUS_SPEED_KMH'] = '25';
  process.env['STOP_DWELL_TIME_S'] = '30';
  process.env['WALKING_SPEED_KMH'] = '4.5';
  process.env['DEFAULT_HEADWAY_S'] = '600';
  process.env['MAX_BAG_SIZE'] = '5';
  process.env['MAX_JOURNEY_RESULTS'] = '8';
  loadConfig();
});

/**
 * Mock graph topology:
 *
 * Route "A": S1 -> S2 -> S3 (cumulative: 0, 120, 300)
 * Route "B": S3 -> S4 -> S5 (cumulative: 0, 100, 250)
 * Transfer: S3 (shared between routes A and B)
 */
function buildMockGraph(): TransitGraph {
  const graph = new TransitGraph();

  graph.setStop({ stationId: 1, stationName: 'Stop1', lat: 37.78, lng: 29.08 });
  graph.setStop({ stationId: 2, stationName: 'Stop2', lat: 37.781, lng: 29.081 });
  graph.setStop({ stationId: 3, stationName: 'Stop3', lat: 37.782, lng: 29.082 });
  graph.setStop({ stationId: 4, stationName: 'Stop4', lat: 37.783, lng: 29.083 });
  graph.setStop({ stationId: 5, stationName: 'Stop5', lat: 37.784, lng: 29.084 });

  graph.setRoute({
    lineCode: 'A',
    lineName: 'Route A',
    stops: [
      { stationId: 1, sequence: 1, lat: 37.78, lng: 29.08, cumulativeTravelSeconds: 0 },
      { stationId: 2, sequence: 2, lat: 37.781, lng: 29.081, cumulativeTravelSeconds: 120 },
      { stationId: 3, sequence: 3, lat: 37.782, lng: 29.082, cumulativeTravelSeconds: 300 },
    ],
  });

  graph.setRoute({
    lineCode: 'B',
    lineName: 'Route B',
    stops: [
      { stationId: 3, sequence: 1, lat: 37.782, lng: 29.082, cumulativeTravelSeconds: 0 },
      { stationId: 4, sequence: 2, lat: 37.783, lng: 29.083, cumulativeTravelSeconds: 100 },
      { stationId: 5, sequence: 3, lat: 37.784, lng: 29.084, cumulativeTravelSeconds: 250 },
    ],
  });

  return graph;
}

describe('RaptorRouter', () => {
  it('finds a direct route (no transfer)', () => {
    const graph = buildMockGraph();
    const estimator = new TravelTimeEstimator();
    const headways = new Map([['A', 0], ['B', 0]]);
    const router = new RaptorRouter(graph, estimator, headways);

    const journeys = router.route({
      sourceStops: [{ stationId: 1, walkingSeconds: 0, walkingMeters: 0 }],
      targetStops: [{ stationId: 3, walkingSeconds: 0, walkingMeters: 0 }],
      departureTimeSeconds: 36000,
      maxTransfers: 2,
    });

    expect(journeys.length).toBeGreaterThanOrEqual(1);

    const direct = journeys.find((j) => j.transferCount === 0);
    expect(direct).toBeDefined();
    expect(direct!.totalDurationSeconds).toBe(300);
  });

  it('finds a 1-transfer route via shared stop', () => {
    const graph = buildMockGraph();
    const estimator = new TravelTimeEstimator();
    const headways = new Map([['A', 0], ['B', 0]]);
    const router = new RaptorRouter(graph, estimator, headways);

    const journeys = router.route({
      sourceStops: [{ stationId: 1, walkingSeconds: 0, walkingMeters: 0 }],
      targetStops: [{ stationId: 5, walkingSeconds: 0, walkingMeters: 0 }],
      departureTimeSeconds: 36000,
      maxTransfers: 2,
    });

    expect(journeys.length).toBeGreaterThanOrEqual(1);

    const transferJourney = journeys.find((j) => j.transferCount === 1);
    expect(transferJourney).toBeDefined();
  });

  it('returns empty when no route exists', () => {
    const graph = new TransitGraph();
    graph.setStop({ stationId: 1, stationName: 'A', lat: 37.78, lng: 29.08 });
    graph.setStop({ stationId: 99, stationName: 'B', lat: 37.9, lng: 29.2 });

    const estimator = new TravelTimeEstimator();
    const router = new RaptorRouter(graph, estimator, new Map());

    const journeys = router.route({
      sourceStops: [{ stationId: 1, walkingSeconds: 0, walkingMeters: 0 }],
      targetStops: [{ stationId: 99, walkingSeconds: 0, walkingMeters: 0 }],
      departureTimeSeconds: 36000,
      maxTransfers: 2,
    });

    expect(journeys).toHaveLength(0);
  });

  it('includes walking legs for source/target distance', () => {
    const graph = buildMockGraph();
    const estimator = new TravelTimeEstimator();
    const headways = new Map([['A', 0], ['B', 0]]);
    const router = new RaptorRouter(graph, estimator, headways);

    const journeys = router.route({
      sourceStops: [{ stationId: 1, walkingSeconds: 60, walkingMeters: 75 }],
      targetStops: [{ stationId: 3, walkingSeconds: 30, walkingMeters: 35 }],
      departureTimeSeconds: 36000,
      maxTransfers: 2,
    });

    expect(journeys.length).toBeGreaterThanOrEqual(1);
    const j = journeys[0]!;
    expect(j.totalDurationSeconds).toBe(300 + 60 + 30);
    expect(j.totalWalkingSeconds).toBeGreaterThanOrEqual(60 + 30);
  });

  it('applies headway-based waiting time', () => {
    const graph = buildMockGraph();
    const estimator = new TravelTimeEstimator();
    const headways = new Map([['A', 600]]);
    const router = new RaptorRouter(graph, estimator, headways);

    const journeys = router.route({
      sourceStops: [{ stationId: 1, walkingSeconds: 0, walkingMeters: 0 }],
      targetStops: [{ stationId: 3, walkingSeconds: 0, walkingMeters: 0 }],
      departureTimeSeconds: 36000,
      maxTransfers: 2,
    });

    expect(journeys.length).toBeGreaterThanOrEqual(1);
    const j = journeys[0]!;
    expect(j.totalDurationSeconds).toBe(300 + 300);
  });

  it('uses default headway when no schedule data', () => {
    const graph = buildMockGraph();
    const estimator = new TravelTimeEstimator();
    const router = new RaptorRouter(graph, estimator, new Map());

    const journeys = router.route({
      sourceStops: [{ stationId: 1, walkingSeconds: 0, walkingMeters: 0 }],
      targetStops: [{ stationId: 3, walkingSeconds: 0, walkingMeters: 0 }],
      departureTimeSeconds: 36000,
      maxTransfers: 2,
    });

    expect(journeys.length).toBeGreaterThanOrEqual(1);
    const j = journeys[0]!;
    expect(j.totalDurationSeconds).toBe(300 + 300);
  });
});
