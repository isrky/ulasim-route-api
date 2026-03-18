export interface RaptorQuery {
  sourceStops: SourceStop[];
  targetStops: TargetStop[];
  departureTimeSeconds: number;
  maxTransfers: number;
}

export interface SourceStop {
  stationId: number;
  walkingSeconds: number;
  walkingMeters: number;
}

export interface TargetStop {
  stationId: number;
  walkingSeconds: number;
  walkingMeters: number;
}

export interface BagLabel {
  arrivalTime: number;
  boardedRoute: string | null;
  boardedAtStop: number | null;
  previousLabel: BagLabel | null;
  legType: 'walk' | 'bus' | 'initial';
  round: number;
  stopId: number;
  waitingSeconds: number;
}

export function addToBag(
  bags: Map<number, BagLabel[]>,
  stopId: number,
  candidate: BagLabel,
  maxBagSize: number,
): boolean {
  const bag = bags.get(stopId) ?? [];

  const dominated = bag.some(
    (e) =>
      e.arrivalTime <= candidate.arrivalTime &&
      e.boardedRoute === candidate.boardedRoute,
  );
  if (dominated) return false;

  const filtered = bag.filter(
    (e) =>
      !(
        candidate.arrivalTime <= e.arrivalTime &&
        candidate.boardedRoute === e.boardedRoute
      ),
  );
  filtered.push(candidate);
  filtered.sort((a, b) => a.arrivalTime - b.arrivalTime);
  bags.set(stopId, filtered.slice(0, maxBagSize));
  return true;
}

export function getBestArrivalFromBag(
  bags: Map<number, BagLabel[]>,
  stopId: number,
): number {
  const bag = bags.get(stopId);
  if (!bag || bag.length === 0) return Number.MAX_SAFE_INTEGER;
  return bag[0]!.arrivalTime;
}

export interface Journey {
  totalDurationSeconds: number;
  totalWalkingSeconds: number;
  totalWalkingMeters: number;
  transferCount: number;
  departureTimeSeconds: number;
  arrivalTimeSeconds: number;
  legs: Leg[];
}

export interface Leg {
  type: 'walk' | 'bus';
  fromStationId: number | null;
  fromStationName: string;
  fromLat: number;
  fromLng: number;
  toStationId: number | null;
  toStationName: string;
  toLat: number;
  toLng: number;
  durationSeconds: number;
  distanceMeters: number;
  lineCode: string | null;
  lineName: string | null;
  stopCount: number;
  departureTimeSeconds: number;
  arrivalTimeSeconds: number;
}
