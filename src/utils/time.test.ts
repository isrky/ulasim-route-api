import { describe, it, expect } from 'vitest';
import {
  parseSureString,
  secondsToSureString,
  timeOfDaySeconds,
  formatSecondsAsHHMM,
  durationToSeconds,
} from './time.js';

describe('parseSureString', () => {
  it('parses HH:MM:SS format', () => {
    expect(parseSureString('1:30:0')).toBe(5400);
    expect(parseSureString('0:5:0')).toBe(300);
    expect(parseSureString('0:0:45')).toBe(45);
  });

  it('parses zero', () => {
    expect(parseSureString('0:0:0')).toBe(0);
  });

  it('handles double-digit values', () => {
    expect(parseSureString('12:30:15')).toBe(12 * 3600 + 30 * 60 + 15);
  });

  it('handles partial strings gracefully', () => {
    expect(parseSureString('1:2')).toBe(3720);
    expect(parseSureString('5')).toBe(18000);
  });
});

describe('secondsToSureString', () => {
  it('converts seconds to H:M:S', () => {
    expect(secondsToSureString(5400)).toBe('1:30:0');
    expect(secondsToSureString(0)).toBe('0:0:0');
    expect(secondsToSureString(3661)).toBe('1:1:1');
  });

  it('roundtrips with parseSureString', () => {
    const original = 7265;
    expect(parseSureString(secondsToSureString(original))).toBe(original);
  });
});

describe('timeOfDaySeconds', () => {
  it('returns seconds since midnight for a given date', () => {
    const d = new Date('2026-03-18T15:30:45');
    expect(timeOfDaySeconds(d)).toBe(15 * 3600 + 30 * 60 + 45);
  });

  it('returns 0 for midnight', () => {
    const d = new Date('2026-03-18T00:00:00');
    expect(timeOfDaySeconds(d)).toBe(0);
  });

  it('defaults to current time when no arg', () => {
    const result = timeOfDaySeconds();
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThan(86400);
  });
});

describe('formatSecondsAsHHMM', () => {
  it('formats with zero-padded hours and minutes', () => {
    expect(formatSecondsAsHHMM(0)).toBe('00:00');
    expect(formatSecondsAsHHMM(3600)).toBe('01:00');
    expect(formatSecondsAsHHMM(5400)).toBe('01:30');
    expect(formatSecondsAsHHMM(36000)).toBe('10:00');
  });

  it('truncates seconds (floor)', () => {
    expect(formatSecondsAsHHMM(3661)).toBe('01:01');
    expect(formatSecondsAsHHMM(59)).toBe('00:00');
    expect(formatSecondsAsHHMM(60)).toBe('00:01');
  });
});

describe('durationToSeconds', () => {
  it('converts Duration to total seconds', () => {
    expect(durationToSeconds({ hours: 1, minutes: 30, seconds: 15 })).toBe(5415);
    expect(durationToSeconds({ hours: 0, minutes: 0, seconds: 0 })).toBe(0);
  });
});
