export interface LatLng {
  lat: number;
  lng: number;
}

export interface Duration {
  hours: number;
  minutes: number;
  seconds: number;
}

export function durationToSeconds(d: Duration): number {
  return d.hours * 3600 + d.minutes * 60 + d.seconds;
}

export function secondsToDuration(totalSeconds: number): Duration {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.round(totalSeconds % 60);
  return { hours, minutes, seconds };
}

export function formatDuration(d: Duration): string {
  const parts: string[] = [];
  if (d.hours > 0) parts.push(`${d.hours}sa`);
  if (d.minutes > 0) parts.push(`${d.minutes}dk`);
  if (d.seconds > 0 && d.hours === 0) parts.push(`${d.seconds}sn`);
  return parts.join(' ') || '0dk';
}

export function parseSure(sure: string): Duration {
  const parts = sure.split(':').map(Number);
  return {
    hours: parts[0] ?? 0,
    minutes: parts[1] ?? 0,
    seconds: parts[2] ?? 0,
  };
}
