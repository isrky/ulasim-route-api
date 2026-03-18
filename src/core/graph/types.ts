export interface StopNode {
  stationId: number;
  stationName: string;
  lat: number;
  lng: number;
}

export interface RoutePattern {
  lineCode: string;
  lineName: string;
  stops: StopOnRoute[];
}

export interface StopOnRoute {
  stationId: number;
  sequence: number;
  lat: number;
  lng: number;
  cumulativeTravelSeconds: number;
}

export interface TransferEdge {
  fromStationId: number;
  toStationId: number;
  walkingSeconds: number;
  walkingMeters: number;
}
