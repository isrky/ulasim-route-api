import { haversineDistance, walkingTimeSeconds } from '../spatial/haversine.js';
import { getAverageBusSpeedKmh, getDwellTimeSeconds, getWalkingSpeedKmh } from './speed-model.js';
import type { LatLng } from '../../types/common.js';
import type { WalkingService } from '../../services/walking.js';

interface LearnedEntry {
  seconds: number;
  sampleCount: number;
}

export class TravelTimeEstimator {
  private learnedTimes = new Map<string, LearnedEntry>();
  private walkingService: WalkingService | null = null;

  setWalkingService(ws: WalkingService): void {
    this.walkingService = ws;
  }

  estimateBusTravelSeconds(
    from: LatLng,
    to: LatLng,
    lineCode: string,
    _stopCount = 1,
  ): number {
    const key = this.edgeKey(from, to, lineCode);
    const learned = this.learnedTimes.get(key);
    if (learned !== undefined) return learned.seconds;

    const distanceM = haversineDistance(from, to);
    const speedKmh = getAverageBusSpeedKmh(lineCode);
    const speedMs = (speedKmh * 1000) / 3600;
    const travelTime = distanceM / speedMs;
    const dwellTime = getDwellTimeSeconds();

    return Math.ceil(travelTime + dwellTime);
  }

  estimateSegmentSeconds(
    stops: LatLng[],
    lineCode: string,
  ): number {
    let total = 0;
    for (let i = 0; i < stops.length - 1; i++) {
      total += this.estimateBusTravelSeconds(stops[i]!, stops[i + 1]!, lineCode);
    }
    return total;
  }

  estimateWalkingSeconds(from: LatLng, to: LatLng): number {
    const dist = haversineDistance(from, to);
    return walkingTimeSeconds(dist, getWalkingSpeedKmh());
  }

  async estimateWalkingAsync(from: LatLng, to: LatLng): Promise<{ seconds: number; meters: number }> {
    if (this.walkingService) {
      const route = await this.walkingService.getWalkingRoute(from, to);
      return { seconds: route.durationSeconds, meters: route.distanceMeters };
    }
    const dist = haversineDistance(from, to);
    return {
      seconds: walkingTimeSeconds(dist, getWalkingSpeedKmh()),
      meters: Math.round(dist),
    };
  }

  estimateWalkingDistance(from: LatLng, to: LatLng): number {
    return Math.round(haversineDistance(from, to));
  }

  recordObservedTime(from: LatLng, to: LatLng, lineCode: string, seconds: number): void {
    const key = this.edgeKey(from, to, lineCode);
    const existing = this.learnedTimes.get(key);
    if (existing !== undefined) {
      existing.seconds = Math.round(existing.seconds * 0.7 + seconds * 0.3);
      existing.sampleCount++;
    } else {
      this.learnedTimes.set(key, { seconds, sampleCount: 1 });
    }
  }

  loadLearnedTimes(data: Map<string, { seconds: number; sampleCount: number }>): void {
    for (const [key, entry] of data) {
      this.learnedTimes.set(key, { seconds: entry.seconds, sampleCount: entry.sampleCount });
    }
  }

  exportLearnedTimes(): Array<{ edgeKey: string; seconds: number; sampleCount: number }> {
    return Array.from(this.learnedTimes.entries()).map(([edgeKey, entry]) => ({
      edgeKey,
      seconds: entry.seconds,
      sampleCount: entry.sampleCount,
    }));
  }

  get learnedEdgeCount(): number {
    return this.learnedTimes.size;
  }

  private edgeKey(from: LatLng, to: LatLng, lineCode: string): string {
    return `${lineCode}:${from.lat.toFixed(4)},${from.lng.toFixed(4)}->${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
  }
}
