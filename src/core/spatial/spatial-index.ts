import RBush from 'rbush';
import type { LatLng } from '../../types/common.js';
import { haversineDistance, boundingBox } from './haversine.js';

interface StopItem {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  stationId: number;
  stationName: string;
  lat: number;
  lng: number;
}

export interface NearbyStop {
  stationId: number;
  stationName: string;
  lat: number;
  lng: number;
  distanceMeters: number;
}

export class SpatialIndex {
  private tree = new RBush<StopItem>();
  private stopsById = new Map<number, StopItem>();

  load(
    stops: Array<{
      stationId: number;
      stationName: string;
      lat: number;
      lng: number;
    }>,
  ): void {
    this.tree = new RBush<StopItem>();
    this.stopsById.clear();

    const items: StopItem[] = stops.map((s) => {
      const item: StopItem = {
        minX: s.lng,
        maxX: s.lng,
        minY: s.lat,
        maxY: s.lat,
        stationId: s.stationId,
        stationName: s.stationName,
        lat: s.lat,
        lng: s.lng,
      };
      this.stopsById.set(s.stationId, item);
      return item;
    });

    this.tree.load(items);
  }

  findNearby(center: LatLng, radiusMeters: number): NearbyStop[] {
    const bbox = boundingBox(center, radiusMeters);

    const candidates = this.tree.search({
      minX: bbox.minLng,
      maxX: bbox.maxLng,
      minY: bbox.minLat,
      maxY: bbox.maxLat,
    });

    const results: NearbyStop[] = [];

    for (const item of candidates) {
      const dist = haversineDistance(center, { lat: item.lat, lng: item.lng });
      if (dist <= radiusMeters) {
        results.push({
          stationId: item.stationId,
          stationName: item.stationName,
          lat: item.lat,
          lng: item.lng,
          distanceMeters: Math.round(dist),
        });
      }
    }

    results.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return results;
  }

  getStop(stationId: number): StopItem | undefined {
    return this.stopsById.get(stationId);
  }

  get size(): number {
    return this.stopsById.size;
  }
}
