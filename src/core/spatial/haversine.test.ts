import { describe, it, expect } from 'vitest';
import { haversineDistance, walkingTimeSeconds, boundingBox } from './haversine.js';

describe('haversineDistance', () => {
  it('returns 0 for the same point', () => {
    const p = { lat: 37.784, lng: 29.084 };
    expect(haversineDistance(p, p)).toBeCloseTo(0, 5);
  });

  it('calculates distance between two Denizli stops (~1.1 km)', () => {
    const bayramyeri = { lat: 37.783969, lng: 29.084127 };
    const valilik = { lat: 37.782507, lng: 29.084847 };
    const dist = haversineDistance(bayramyeri, valilik);
    expect(dist).toBeGreaterThan(150);
    expect(dist).toBeLessThan(200);
  });

  it('calculates long-distance (Istanbul-Ankara ~350 km)', () => {
    const istanbul = { lat: 41.0082, lng: 28.9784 };
    const ankara = { lat: 39.9334, lng: 32.8597 };
    const dist = haversineDistance(istanbul, ankara);
    expect(dist).toBeGreaterThan(340_000);
    expect(dist).toBeLessThan(360_000);
  });

  it('is symmetric', () => {
    const a = { lat: 37.78, lng: 29.08 };
    const b = { lat: 37.74, lng: 29.11 };
    expect(haversineDistance(a, b)).toBeCloseTo(haversineDistance(b, a), 5);
  });

  it('handles equator crossing', () => {
    const north = { lat: 1, lng: 0 };
    const south = { lat: -1, lng: 0 };
    const dist = haversineDistance(north, south);
    expect(dist).toBeGreaterThan(220_000);
    expect(dist).toBeLessThan(224_000);
  });
});

describe('walkingTimeSeconds', () => {
  it('returns correct time at 4.5 km/h for 500m', () => {
    const seconds = walkingTimeSeconds(500, 4.5);
    const expected = Math.ceil(500 / (4.5 * 1000 / 3600));
    expect(seconds).toBe(expected);
  });

  it('returns 0-ish for 0 distance', () => {
    expect(walkingTimeSeconds(0, 4.5)).toBe(0);
  });

  it('ceiling rounds up', () => {
    const seconds = walkingTimeSeconds(1, 4.5);
    expect(seconds).toBe(1);
  });

  it('scales linearly with distance', () => {
    const t100 = walkingTimeSeconds(100, 5);
    const t200 = walkingTimeSeconds(200, 5);
    expect(Math.abs(t200 - 2 * t100)).toBeLessThanOrEqual(1);
  });
});

describe('boundingBox', () => {
  it('returns a box centered on the point', () => {
    const center = { lat: 37.784, lng: 29.084 };
    const box = boundingBox(center, 500);

    expect(box.minLat).toBeLessThan(center.lat);
    expect(box.maxLat).toBeGreaterThan(center.lat);
    expect(box.minLng).toBeLessThan(center.lng);
    expect(box.maxLng).toBeGreaterThan(center.lng);
  });

  it('is roughly symmetric around the center', () => {
    const center = { lat: 37.784, lng: 29.084 };
    const box = boundingBox(center, 1000);

    const latDelta1 = center.lat - box.minLat;
    const latDelta2 = box.maxLat - center.lat;
    expect(latDelta1).toBeCloseTo(latDelta2, 10);
  });

  it('larger radius produces larger box', () => {
    const center = { lat: 37.784, lng: 29.084 };
    const small = boundingBox(center, 200);
    const large = boundingBox(center, 2000);

    expect(large.maxLat - large.minLat).toBeGreaterThan(small.maxLat - small.minLat);
    expect(large.maxLng - large.minLng).toBeGreaterThan(small.maxLng - small.minLng);
  });

  it('500m box spans roughly 0.009 degrees lat', () => {
    const center = { lat: 37.784, lng: 29.084 };
    const box = boundingBox(center, 500);
    const latSpan = box.maxLat - box.minLat;
    expect(latSpan).toBeGreaterThan(0.008);
    expect(latSpan).toBeLessThan(0.010);
  });
});
