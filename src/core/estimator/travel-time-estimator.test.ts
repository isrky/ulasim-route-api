import { describe, it, expect, beforeAll } from 'vitest';
import { TravelTimeEstimator } from './travel-time-estimator.js';
import { loadConfig } from '../../config/index.js';

beforeAll(() => {
  process.env['DEFAULT_BUS_SPEED_KMH'] = '18';
  process.env['OUTER_BUS_SPEED_KMH'] = '25';
  process.env['STOP_DWELL_TIME_S'] = '30';
  process.env['WALKING_SPEED_KMH'] = '4.5';
  loadConfig();
});

describe('TravelTimeEstimator', () => {
  const bayramyeri = { lat: 37.783969, lng: 29.084127 };
  const valilik = { lat: 37.782507, lng: 29.084847 };

  describe('estimateBusTravelSeconds', () => {
    it('returns a positive value for distinct stops', () => {
      const est = new TravelTimeEstimator();
      const seconds = est.estimateBusTravelSeconds(bayramyeri, valilik, '310');
      expect(seconds).toBeGreaterThan(30);
      expect(seconds).toBeLessThan(120);
    });

    it('returns dwell time only for same point', () => {
      const est = new TravelTimeEstimator();
      const seconds = est.estimateBusTravelSeconds(bayramyeri, bayramyeri, '310');
      expect(seconds).toBe(30);
    });

    it('uses learned time when available', () => {
      const est = new TravelTimeEstimator();
      est.recordObservedTime(bayramyeri, valilik, '310', 42);
      const seconds = est.estimateBusTravelSeconds(bayramyeri, valilik, '310');
      expect(seconds).toBe(42);
    });
  });

  describe('estimateSegmentSeconds', () => {
    it('sums consecutive stop pairs', () => {
      const est = new TravelTimeEstimator();
      const mid = { lat: 37.783, lng: 29.0845 };
      const segTime = est.estimateSegmentSeconds([bayramyeri, mid, valilik], '310');
      const directTime = est.estimateBusTravelSeconds(bayramyeri, valilik, '310');
      expect(segTime).toBeGreaterThan(directTime);
    });

    it('returns 0 for single-stop segment', () => {
      const est = new TravelTimeEstimator();
      expect(est.estimateSegmentSeconds([bayramyeri], '310')).toBe(0);
    });
  });

  describe('estimateWalkingSeconds', () => {
    it('returns walking time at 4.5 km/h', () => {
      const est = new TravelTimeEstimator();
      const seconds = est.estimateWalkingSeconds(bayramyeri, valilik);
      expect(seconds).toBeGreaterThan(100);
      expect(seconds).toBeLessThan(200);
    });
  });

  describe('estimateWalkingDistance', () => {
    it('returns haversine distance rounded', () => {
      const est = new TravelTimeEstimator();
      const dist = est.estimateWalkingDistance(bayramyeri, valilik);
      expect(dist).toBeGreaterThan(150);
      expect(dist).toBeLessThan(200);
      expect(Number.isInteger(dist)).toBe(true);
    });
  });

  describe('recordObservedTime', () => {
    it('stores first observation directly', () => {
      const est = new TravelTimeEstimator();
      est.recordObservedTime(bayramyeri, valilik, '110', 60);
      expect(est.learnedEdgeCount).toBe(1);
      expect(est.estimateBusTravelSeconds(bayramyeri, valilik, '110')).toBe(60);
    });

    it('applies EMA on subsequent observations', () => {
      const est = new TravelTimeEstimator();
      est.recordObservedTime(bayramyeri, valilik, '110', 100);
      est.recordObservedTime(bayramyeri, valilik, '110', 200);
      const learned = est.estimateBusTravelSeconds(bayramyeri, valilik, '110');
      expect(learned).toBe(Math.round(100 * 0.7 + 200 * 0.3));
    });
  });

  describe('loadLearnedTimes / exportLearnedTimes', () => {
    it('loads external learned data', () => {
      const est = new TravelTimeEstimator();
      const data = new Map([
        ['110:37.7840,29.0841->37.7825,29.0848', { seconds: 55, sampleCount: 10 }],
      ]);
      est.loadLearnedTimes(data);
      expect(est.learnedEdgeCount).toBe(1);
    });

    it('exports learned data for persistence', () => {
      const est = new TravelTimeEstimator();
      est.recordObservedTime(bayramyeri, valilik, '110', 60);
      const exported = est.exportLearnedTimes();
      expect(exported).toHaveLength(1);
      expect(exported[0]!.seconds).toBe(60);
      expect(exported[0]!.sampleCount).toBe(1);
    });
  });
});
