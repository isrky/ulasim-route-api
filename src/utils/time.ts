import type { Duration } from '../types/common.js';

export function parseSureString(sure: string): number {
  const parts = sure.split(':').map(Number);
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const s = parts[2] ?? 0;
  return h * 3600 + m * 60 + s;
}

export function secondsToSureString(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.round(totalSeconds % 60);
  return `${h}:${m}:${s}`;
}

export function parseISOToTimestamp(iso: string): number {
  return new Date(iso).getTime();
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function timeOfDaySeconds(date?: Date): number {
  const d = date ?? new Date();
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
}

export function formatSecondsAsHHMM(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function durationToSeconds(d: Duration): number {
  return d.hours * 3600 + d.minutes * 60 + d.seconds;
}
