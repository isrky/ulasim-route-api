export interface DenizliApiResponse<T> {
  isSuccess: boolean;
  value: T;
  error: string | null;
}

export interface RouteInfo {
  lineCode: string;
  lineNo: number;
  lineName: string;
  shortLineName: string;
}

export interface StationInfo {
  stationId: number;
  stationName: string;
  latitude: string;
  longitude: string;
  latitudeF: string;
  longitudeF: string;
  isActive: boolean;
  distance: number;
}

export interface RouteStation {
  sequence: number;
  stationId: number;
  stationName: string;
  latitude: string;
  longitude: string;
  sure: string;
}

export interface RouteStationsResponse {
  stations: RouteStation[];
  start: string;
  end: string;
  routeName: string;
}

export interface BusArrival {
  hatno: string;
  hatadi: string;
  plaka: string;
  hiz: string;
  latitude: string;
  longitude: string;
  kalanduraksayisi: string;
  beklenenDurakSira: string;
  otobusDurakSira: string;
  kalkisaKadarkiDakika: string;
  sure: string;
  xmlYazmaSaati: string | null;
  text: string | null;
}

export interface BusDataForStationResponse {
  busList: BusArrival[];
  stationName: string;
  stationId: string;
  longitude: string;
  latitude: string;
}

export interface NextBusTimeResponse {
  busTime: string;
}

export interface LiveBusData {
  plate: string;
  latitude: string;
  longitude: string;
  color: string;
  speed: string;
  direction: string;
  editDate: string;
  routeCode: string;
  cicoId: number;
  rsreId: number;
  stopId: number;
  checkInTime: string;
  checkOutTime: string | null;
  ignition: boolean;
}
