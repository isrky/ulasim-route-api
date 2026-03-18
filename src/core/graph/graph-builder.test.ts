import { describe, it, expect, beforeAll } from 'vitest';
import { GraphBuilder } from './graph-builder.js';
import { TravelTimeEstimator } from '../estimator/travel-time-estimator.js';
import { loadConfig } from '../../config/index.js';
import type { RouteInfo, StationInfo, RouteStationsResponse } from '../../types/denizli-api.js';

beforeAll(() => {
  process.env['DEFAULT_BUS_SPEED_KMH'] = '18';
  process.env['OUTER_BUS_SPEED_KMH'] = '25';
  process.env['STOP_DWELL_TIME_S'] = '30';
  process.env['WALKING_SPEED_KMH'] = '4.5';
  process.env['MAX_WALKING_DISTANCE_M'] = '500';
  loadConfig();
});

const mockStations: StationInfo[] = [
  { stationId: 1, stationName: 'STOP A', latitude: '37.780', longitude: '29.080', latitudeF: '', longitudeF: '', isActive: true, distance: 0 },
  { stationId: 2, stationName: 'STOP B', latitude: '37.781', longitude: '29.081', latitudeF: '', longitudeF: '', isActive: true, distance: 0 },
  { stationId: 3, stationName: 'STOP C', latitude: '37.782', longitude: '29.082', latitudeF: '', longitudeF: '', isActive: true, distance: 0 },
  { stationId: 4, stationName: 'STOP A', latitude: '37.7801', longitude: '29.0801', latitudeF: '', longitudeF: '', isActive: true, distance: 0 },
  { stationId: 99, stationName: 'INACTIVE', latitude: '37.790', longitude: '29.090', latitudeF: '', longitudeF: '', isActive: false, distance: 0 },
];

const mockRoutes: RouteInfo[] = [
  { lineCode: '110', lineNo: 1, lineName: '110-TEST', shortLineName: '110' },
  { lineCode: '911', lineNo: 2, lineName: '911-NIGHT', shortLineName: '911' },
];

const mockRouteStations = new Map<string, RouteStationsResponse>([
  ['110', {
    stations: [
      { sequence: 1, stationId: 1, stationName: 'STOP A', latitude: '37.780', longitude: '29.080', sure: '0:0:0' },
      { sequence: 2, stationId: 2, stationName: 'STOP B', latitude: '37.781', longitude: '29.081', sure: '0:2:0' },
      { sequence: 3, stationId: 3, stationName: 'STOP C', latitude: '37.782', longitude: '29.082', sure: '0:5:0' },
    ],
    start: 'STOP A', end: 'STOP C', routeName: '110-TEST',
  }],
]);

describe('GraphBuilder', () => {
  it('builds a graph with correct stop count (excludes inactive)', async () => {
    const estimator = new TravelTimeEstimator();
    const builder = new GraphBuilder(estimator);
    const graph = await builder.build(mockRoutes, mockStations, mockRouteStations);

    expect(graph.stopCount).toBe(4);
    expect(graph.getStop(99)).toBeUndefined();
  });

  it('excludes night/supplementary routes', async () => {
    const estimator = new TravelTimeEstimator();
    const builder = new GraphBuilder(estimator);
    const graph = await builder.build(mockRoutes, mockStations, mockRouteStations);

    expect(graph.routeCount).toBe(1);
    expect(graph.getRoute('110')).toBeDefined();
    expect(graph.getRoute('911')).toBeUndefined();
  });

  it('creates route with stops and cumulative travel times', async () => {
    const estimator = new TravelTimeEstimator();
    const builder = new GraphBuilder(estimator);
    const graph = await builder.build(mockRoutes, mockStations, mockRouteStations);

    const route = graph.getRoute('110');
    expect(route).toBeDefined();
    expect(route!.stops).toHaveLength(3);
    expect(route!.stops[0]!.cumulativeTravelSeconds).toBe(0);
    expect(route!.stops[1]!.cumulativeTravelSeconds).toBeGreaterThan(0);
    expect(route!.stops[2]!.cumulativeTravelSeconds).toBeGreaterThan(route!.stops[1]!.cumulativeTravelSeconds);
  });

  it('creates same-name transfer edges', async () => {
    const estimator = new TravelTimeEstimator();
    const builder = new GraphBuilder(estimator);
    const graph = await builder.build(mockRoutes, mockStations, mockRouteStations);

    const transfers = graph.getTransfers(1);
    const sameNameTransfer = transfers.find((t) => t.toStationId === 4);
    expect(sameNameTransfer).toBeDefined();
    expect(sameNameTransfer!.walkingSeconds).toBe(60);
    expect(sameNameTransfer!.walkingMeters).toBe(50);
  });

  it('creates distance-based transfer edges within walking distance', async () => {
    const estimator = new TravelTimeEstimator();
    const builder = new GraphBuilder(estimator);
    const graph = await builder.build(mockRoutes, mockStations, mockRouteStations);

    const transfers = graph.getTransfers(1);
    const nearbyTransfer = transfers.find((t) => t.toStationId === 2);
    if (nearbyTransfer) {
      expect(nearbyTransfer.walkingMeters).toBeGreaterThan(0);
      expect(nearbyTransfer.walkingSeconds).toBeGreaterThan(0);
    }
  });

  it('indexes routes per stop correctly', async () => {
    const estimator = new TravelTimeEstimator();
    const builder = new GraphBuilder(estimator);
    const graph = await builder.build(mockRoutes, mockStations, mockRouteStations);

    const routesForStop1 = graph.getRoutesForStop(1);
    expect(routesForStop1).toContain('110');

    const routesForStop4 = graph.getRoutesForStop(4);
    expect(routesForStop4).toHaveLength(0);
  });
});
