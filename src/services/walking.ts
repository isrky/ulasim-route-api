import { getConfig } from '../config/index.js';
import { getLogger } from '../utils/logger.js';
import { haversineDistance, walkingTimeSeconds } from '../core/spatial/haversine.js';
import type { LatLng } from '../types/common.js';

export interface WalkingRoute {
  distanceMeters: number;
  durationSeconds: number;
}

const GRID_PRECISION = 4;
const MAX_CACHE_SIZE = 50_000;

export class WalkingService {
  private cache = new Map<string, WalkingRoute>();
  private available = true;
  private lastHealthCheck = 0;
  private healthCheckIntervalMs = 60_000;

  private cacheKey(from: LatLng, to: LatLng): string {
    return `${from.lat.toFixed(GRID_PRECISION)},${from.lng.toFixed(GRID_PRECISION)}->${to.lat.toFixed(GRID_PRECISION)},${to.lng.toFixed(GRID_PRECISION)}`;
  }

  async getWalkingRoute(from: LatLng, to: LatLng): Promise<WalkingRoute> {
    const key = this.cacheKey(from, to);
    const cached = this.cache.get(key);
    if (cached) return cached;

    if (this.available) {
      try {
        const result = await this.fetchFromGraphHopper(from, to);
        this.putCache(key, result);
        return result;
      } catch {
        this.markUnavailable();
      }
    }

    const result = this.haversineFallback(from, to);
    this.putCache(key, result);
    return result;
  }

  async getWalkingRouteBatch(
    pairs: Array<{ from: LatLng; to: LatLng }>,
  ): Promise<WalkingRoute[]> {
    return Promise.all(pairs.map((p) => this.getWalkingRoute(p.from, p.to)));
  }

  private async fetchFromGraphHopper(from: LatLng, to: LatLng): Promise<WalkingRoute> {
    const config = getConfig();
    const url = `${config.GRAPHHOPPER_URL}/route?point=${from.lat},${from.lng}&point=${to.lat},${to.lng}&profile=foot&locale=tr&calc_points=false`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`GraphHopper HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        paths?: Array<{ distance?: number; time?: number }>;
      };

      const path = data.paths?.[0];
      if (!path || path.distance === undefined || path.time === undefined) {
        throw new Error('Invalid GraphHopper response');
      }

      return {
        distanceMeters: Math.round(path.distance),
        durationSeconds: Math.ceil(path.time / 1000),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private haversineFallback(from: LatLng, to: LatLng): WalkingRoute {
    const config = getConfig();
    const dist = haversineDistance(from, to);
    const detourFactor = 1.3;
    const walkDist = Math.round(dist * detourFactor);
    return {
      distanceMeters: walkDist,
      durationSeconds: walkingTimeSeconds(walkDist, config.WALKING_SPEED_KMH),
    };
  }

  private markUnavailable(): void {
    if (this.available) {
      this.available = false;
      this.lastHealthCheck = Date.now();
      getLogger().warn('GraphHopper unavailable, falling back to Haversine');
    }
  }

  async checkHealth(): Promise<boolean> {
    if (Date.now() - this.lastHealthCheck < this.healthCheckIntervalMs) {
      return this.available;
    }

    this.lastHealthCheck = Date.now();

    try {
      const config = getConfig();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);

      const response = await fetch(`${config.GRAPHHOPPER_URL}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.ok) {
        if (!this.available) {
          this.available = true;
          getLogger().info('GraphHopper is available again');
        }
        return true;
      }
    } catch {
      // still unavailable
    }

    return false;
  }

  isAvailable(): boolean {
    return this.available;
  }

  private putCache(key: string, value: WalkingRoute): void {
    if (this.cache.size >= MAX_CACHE_SIZE) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, value);
  }
}
