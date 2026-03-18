import { getConfig } from '../../config/index.js';

const OUTER_ROUTE_PREFIXES = ['600', '800', '810', '900', '910', '920', '930'];

export function getAverageBusSpeedKmh(lineCode: string): number {
  const config = getConfig();
  const isOuter = OUTER_ROUTE_PREFIXES.some((p) => lineCode.startsWith(p));
  return isOuter ? config.OUTER_BUS_SPEED_KMH : config.DEFAULT_BUS_SPEED_KMH;
}

export function getDwellTimeSeconds(): number {
  return getConfig().STOP_DWELL_TIME_S;
}

export function getWalkingSpeedKmh(): number {
  return getConfig().WALKING_SPEED_KMH;
}
