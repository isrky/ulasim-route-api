import type { Redis } from 'ioredis';
import { DenizliApiClient } from './denizli-api.js';
import { CacheService } from './cache.js';
import { DatabaseService } from './database.js';
import { GraphBuilder } from '../core/graph/graph-builder.js';
import type { TransitGraph } from '../core/graph/transit-graph.js';
import { TravelTimeEstimator } from '../core/estimator/travel-time-estimator.js';
import { SpatialIndex } from '../core/spatial/spatial-index.js';
import { getConfig } from '../config/index.js';
import { getLogger } from '../utils/logger.js';
import { isRoutableRoute } from '../utils/route-filter.js';
import type {
  RouteInfo,
  StationInfo,
  RouteStationsResponse,
  LiveBusData,
} from '../types/denizli-api.js';
import type { WalkingService } from './walking.js';

export class DataSyncService {
  private api: DenizliApiClient;
  private cache: CacheService;
  private db: DatabaseService;
  private estimator: TravelTimeEstimator;
  private spatialIndex: SpatialIndex;
  private walkingService: WalkingService | null = null;
  private graph: TransitGraph | null = null;
  private headways = new Map<string, number>();
  private liveTimer: ReturnType<typeof setInterval> | null = null;
  private staticTimer: ReturnType<typeof setInterval> | null = null;
  private scheduleTimer: ReturnType<typeof setInterval> | null = null;
  private ready = false;

  private allRoutes: RouteInfo[] = [];
  private allStations: StationInfo[] = [];

  constructor(redis: Redis, db: DatabaseService, walkingService?: WalkingService) {
    this.api = new DenizliApiClient();
    this.cache = new CacheService(redis);
    this.db = db;
    this.estimator = new TravelTimeEstimator();
    this.spatialIndex = new SpatialIndex();
    if (walkingService) {
      this.walkingService = walkingService;
      this.estimator.setWalkingService(walkingService);
    }
  }

  async initialize(): Promise<void> {
    const log = getLogger();
    log.info('Starting initial data sync...');

    try {
      await this.loadLearnedTimes();
      await this.syncStaticData();
      this.ready = true;
      log.info('Initial data sync complete. System is ready.');
    } catch (err) {
      log.error({ error: String(err) }, 'Failed initial data sync, will retry');
      setTimeout(() => this.initialize(), 10_000);
      return;
    }

    this.startPeriodicSync();
  }

  private async loadLearnedTimes(): Promise<void> {
    const log = getLogger();
    const learned = await this.db.getLearnedTimes();
    if (learned.size > 0) {
      this.estimator.loadLearnedTimes(learned);
      log.info({ count: learned.size }, 'Loaded learned travel times from DB');
    }
  }

  private async syncStaticData(): Promise<void> {
    const log = getLogger();
    const start = Date.now();

    log.info('Fetching all routes...');
    this.allRoutes = await this.api.getAllRoutes();
    log.info({ count: this.allRoutes.length }, 'Routes fetched');

    await this.db.upsertRoutes(
      this.allRoutes.map((r) => ({
        lineCode: r.lineCode,
        lineNo: r.lineNo,
        lineName: r.lineName,
        shortLineName: r.shortLineName,
      })),
    );

    const routableRoutes = this.allRoutes.filter((r) => isRoutableRoute(r.lineCode));
    const excludedCount = this.allRoutes.length - routableRoutes.length;
    log.info(
      { routable: routableRoutes.length, excluded: excludedCount },
      'Route filter applied (night + supplementary excluded)',
    );

    log.info('Fetching all stations...');
    this.allStations = await this.api.getAllStations();
    log.info({ count: this.allStations.length }, 'Stations fetched');

    const activeStations = this.allStations
      .filter((s) => s.isActive)
      .map((s) => ({
        stationId: s.stationId,
        stationName: s.stationName,
        lat: parseFloat(s.latitude),
        lng: parseFloat(s.longitude),
        isActive: true,
      }))
      .filter((s) => !isNaN(s.lat) && !isNaN(s.lng));

    await this.db.upsertStations(activeStations);

    this.spatialIndex.load(
      activeStations.map((s) => ({
        stationId: s.stationId,
        stationName: s.stationName,
        lat: s.lat,
        lng: s.lng,
      })),
    );
    log.info({ indexSize: this.spatialIndex.size }, 'Spatial index built');

    log.info('Fetching route stations (routable only)...');
    const routeStationsMap = new Map<string, RouteStationsResponse>();
    const CONCURRENCY = 5;

    for (let i = 0; i < routableRoutes.length; i += CONCURRENCY) {
      const batch = routableRoutes.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map(async (route) => {
          const data = await this.api.getRouteStations(route.lineCode);
          return { lineCode: route.lineCode, data };
        }),
      );

      for (const result of results) {
        if (result.status === 'fulfilled') {
          const { lineCode, data } = result.value;
          if (!data || !data.stations) {
            log.warn({ lineCode }, 'Route stations response was null/empty, skipping');
            continue;
          }
          routeStationsMap.set(lineCode, data);
          await this.db.upsertRouteStations(
            lineCode,
            data.stations.map((s) => ({
              stationId: s.stationId,
              sequence: s.sequence,
              lat: parseFloat(s.latitude),
              lng: parseFloat(s.longitude),
              sure: s.sure,
            })),
          );
        } else {
          log.warn({ error: String(result.reason) }, 'Failed to fetch route stations');
        }
      }
    }

    log.info({ fetched: routeStationsMap.size }, 'Route stations fetched');

    const builder = new GraphBuilder(this.estimator, this.walkingService ?? undefined);
    this.graph = await builder.build(this.allRoutes, this.allStations, routeStationsMap);

    await this.db.saveMeta('lastStaticSync', new Date().toISOString());
    await this.db.saveMeta('routeCount', String(this.graph.routeCount));
    await this.db.saveMeta('stopCount', String(this.graph.stopCount));
    await this.db.saveMeta('transferEdges', String(this.graph.transferEdgeCount));
    await this.db.saveMeta('excludedRoutes', String(excludedCount));

    const elapsed = Date.now() - start;
    log.info({ elapsedMs: elapsed }, 'Static data sync complete');
  }

  private startPeriodicSync(): void {
    const config = getConfig();
    const log = getLogger();

    this.liveTimer = setInterval(async () => {
      try {
        await this.syncLiveData();
      } catch (err) {
        log.error({ error: String(err) }, 'Live data sync failed');
      }
    }, config.SYNC_LIVE_INTERVAL_MS);

    this.staticTimer = setInterval(async () => {
      try {
        log.info('Refreshing static data...');
        await this.syncStaticData();
        log.info('Static data refresh complete');
      } catch (err) {
        log.error({ error: String(err) }, 'Static data refresh failed');
      }
    }, config.SYNC_STATIC_INTERVAL_MS);

    this.scheduleTimer = setInterval(async () => {
      try {
        await this.collectScheduleData();
      } catch (err) {
        log.error({ error: String(err) }, 'Schedule data collection failed');
      }
    }, config.SYNC_SCHEDULE_INTERVAL_MS);

    log.info(
      {
        liveIntervalMs: config.SYNC_LIVE_INTERVAL_MS,
        staticIntervalMs: config.SYNC_STATIC_INTERVAL_MS,
        scheduleIntervalMs: config.SYNC_SCHEDULE_INTERVAL_MS,
      },
      'Periodic sync started',
    );

    this.collectScheduleData().catch((err) => {
      log.warn({ error: String(err) }, 'Initial schedule collection failed');
    });
  }

  private async syncLiveData(): Promise<void> {
    const log = getLogger();
    const routeCodes = this.allRoutes
      .filter((r) => !r.lineCode.endsWith('D') && isRoutableRoute(r.lineCode))
      .map((r) => r.lineCode)
      .slice(0, 20);

    let synced = 0;
    const CONCURRENCY = 3;
    const allLiveData: Array<{ lineCode: string; data: LiveBusData[] }> = [];

    for (let i = 0; i < routeCodes.length; i += CONCURRENCY) {
      const batch = routeCodes.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map(async (lineCode) => {
          const data = await this.api.getLiveData(lineCode);
          await this.cache.setJSON(`live:${lineCode}`, data, 60);
          return { lineCode, data };
        }),
      );

      for (const r of results) {
        if (r.status === 'fulfilled') {
          synced += r.value.data.length;
          allLiveData.push(r.value);
        }
      }
    }

    this.processLiveObservations(allLiveData);

    await this.db.saveMeta('lastLiveSync', new Date().toISOString());
    log.debug({ busesTracked: synced }, 'Live data synced');
  }

  private processLiveObservations(
    liveDataSets: Array<{ lineCode: string; data: LiveBusData[] }>,
  ): void {
    const log = getLogger();
    let observations = 0;

    for (const { lineCode, data } of liveDataSets) {
      if (!this.graph) continue;

      const route = this.graph.getRoute(lineCode);
      if (!route) continue;

      for (const bus of data) {
        if (!bus.checkInTime || !bus.checkOutTime) continue;

        const checkIn = new Date(bus.checkInTime).getTime();
        const checkOut = new Date(bus.checkOutTime).getTime();
        if (isNaN(checkIn) || isNaN(checkOut)) continue;

        const travelMs = checkIn - checkOut;
        if (travelMs <= 0 || travelMs > 3600_000) continue;

        const currentStopId = bus.stopId;
        const currentIdx = this.graph.getStopIndexInRoute(lineCode, currentStopId);
        if (currentIdx === undefined || currentIdx === 0) continue;

        const prevRouteStop = route.stops[currentIdx - 1];
        const currRouteStop = route.stops[currentIdx];
        if (!prevRouteStop || !currRouteStop) continue;

        this.estimator.recordObservedTime(
          { lat: prevRouteStop.lat, lng: prevRouteStop.lng },
          { lat: currRouteStop.lat, lng: currRouteStop.lng },
          lineCode,
          Math.round(travelMs / 1000),
        );
        observations++;
      }
    }

    if (observations > 0) {
      log.debug({ observations }, 'Live travel time observations recorded');
      this.persistLearnedTimes().catch((err) => {
        log.warn({ error: String(err) }, 'Failed to persist learned times');
      });
    }
  }

  private async persistLearnedTimes(): Promise<void> {
    const entries = this.estimator.exportLearnedTimes();
    if (entries.length > 0) {
      await this.db.saveLearnedTimeBatch(entries);
    }
  }

  private async collectScheduleData(): Promise<void> {
    const log = getLogger();
    const config = getConfig();

    const routableRoutes = this.allRoutes.filter(
      (r) => !r.lineCode.endsWith('D') && isRoutableRoute(r.lineCode),
    );

    let collected = 0;
    let duplicates = 0;
    const CONCURRENCY = 3;

    for (let i = 0; i < routableRoutes.length; i += CONCURRENCY) {
      const batch = routableRoutes.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map(async (route) => {
          const response = await this.api.getNextBusTime(route.lineNo);
          return { lineCode: route.lineCode, busTime: response.busTime };
        }),
      );

      for (const result of results) {
        if (result.status !== 'fulfilled') continue;
        const { lineCode, busTime } = result.value;
        if (!busTime) continue;

        const dt = new Date(busTime);
        if (isNaN(dt.getTime())) continue;

        const timeOfDay = dt.getHours() * 3600 + dt.getMinutes() * 60 + dt.getSeconds();

        const saved = await this.db.saveScheduleEntry(lineCode, busTime, timeOfDay);
        if (saved) {
          collected++;
        } else {
          duplicates++;
        }
      }
    }

    await this.db.cleanOldScheduleEntries(config.SCHEDULE_RETENTION_DAYS);
    await this.db.saveMeta('lastScheduleSync', new Date().toISOString());

    const totalEntries = await this.db.getScheduleEntryCount();
    await this.db.saveMeta('scheduleEntries', String(totalEntries));

    this.headways = await this.db.getScheduleHeadways();
    await this.db.saveMeta('headwayRoutes', String(this.headways.size));

    log.info(
      { collected, duplicates, totalEntries, routesScanned: routableRoutes.length, headwayRoutes: this.headways.size },
      'Schedule data collected',
    );
  }

  getGraph(): TransitGraph | null {
    return this.graph;
  }

  getEstimator(): TravelTimeEstimator {
    return this.estimator;
  }

  getSpatialIndex(): SpatialIndex {
    return this.spatialIndex;
  }

  getCacheService(): CacheService {
    return this.cache;
  }

  getDatabaseService(): DatabaseService {
    return this.db;
  }

  getApiClient(): DenizliApiClient {
    return this.api;
  }

  getHeadways(): Map<string, number> {
    return this.headways;
  }

  isReady(): boolean {
    return this.ready && this.graph !== null;
  }

  async shutdown(): Promise<void> {
    if (this.liveTimer) clearInterval(this.liveTimer);
    if (this.staticTimer) clearInterval(this.staticTimer);
    if (this.scheduleTimer) clearInterval(this.scheduleTimer);
    await this.persistLearnedTimes();
    getLogger().info('Data sync service shut down');
  }
}
