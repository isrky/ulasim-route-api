import { getConfig } from '../config/index.js';
import { getLogger } from '../utils/logger.js';
import { DenizliApiError } from '../utils/errors.js';
import type {
  DenizliApiResponse,
  RouteInfo,
  StationInfo,
  RouteStationsResponse,
  BusDataForStationResponse,
  NextBusTimeResponse,
  LiveBusData,
} from '../types/denizli-api.js';

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64; rv:148.0) Gecko/20100101 Firefox/148.0',
  Accept: '*/*',
  'Accept-Language': 'en-US,en;q=0.9',
  'Content-Type': 'application/json; charset=utf-8',
  'X-Requested-With': 'XMLHttpRequest',
  'Sec-GPC': '1',
  Connection: 'keep-alive',
  Referer: 'https://ulasim.denizli.bel.tr/',
  'Sec-Fetch-Dest': 'empty',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'same-origin',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
};

export class DenizliApiClient {
  private baseUrl: string;
  private timeout: number;
  private retryCount: number;
  private retryDelay: number;

  constructor() {
    const config = getConfig();
    this.baseUrl = config.DENIZLI_API_BASE_URL;
    this.timeout = config.DENIZLI_API_TIMEOUT;
    this.retryCount = config.DENIZLI_API_RETRY_COUNT;
    this.retryDelay = config.DENIZLI_API_RETRY_DELAY;
  }

  async getAllRoutes(): Promise<RouteInfo[]> {
    const data = await this.request<DenizliApiResponse<RouteInfo[]>>(
      '/GetAllRoutes',
      'GetAllRoutes',
    );
    return data.value;
  }

  async getAllStations(): Promise<StationInfo[]> {
    const data = await this.request<DenizliApiResponse<StationInfo[]>>(
      '/GetAllStations',
      'GetAllStations',
    );
    return data.value;
  }

  async getRouteStations(routeCode: string): Promise<RouteStationsResponse> {
    const data = await this.request<DenizliApiResponse<RouteStationsResponse>>(
      `/GetRouteStations?routeCode=${encodeURIComponent(routeCode)}`,
      'GetRouteStations',
    );
    return data.value;
  }

  async getBusDataForStation(
    stationId: number,
    routeCode?: string,
  ): Promise<BusDataForStationResponse> {
    const params = new URLSearchParams({ waitingStation: String(stationId) });
    if (routeCode !== undefined) {
      params.set('routeCode', routeCode);
    }
    const data = await this.request<DenizliApiResponse<BusDataForStationResponse>>(
      `/GetBusDataForStation?${params.toString()}`,
      'GetBusDataForStation',
    );
    return data.value;
  }

  async getNextBusTime(lineNo: number): Promise<NextBusTimeResponse> {
    const data = await this.request<DenizliApiResponse<NextBusTimeResponse>>(
      `/GetNextBusTime?lineNo=${lineNo}`,
      'GetNextBusTime',
    );
    return data.value;
  }

  async getLiveData(lineCode: string): Promise<LiveBusData[]> {
    const data = await this.request<DenizliApiResponse<LiveBusData[]>>(
      `/GetLiveData?lineCode=${encodeURIComponent(lineCode)}`,
      'GetLiveData',
    );
    return data.value;
  }

  private async request<T>(path: string, endpoint: string): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const log = getLogger();
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.retryCount; attempt++) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeout);

        const response = await fetch(url, {
          method: 'GET',
          headers: BROWSER_HEADERS,
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = (await response.json()) as T;
        return data;
      } catch (err) {
        lastError = err;
        if (attempt < this.retryCount) {
          const delay = this.retryDelay * Math.pow(2, attempt);
          log.warn(
            { endpoint, attempt: attempt + 1, delay, error: String(err) },
            'API request failed, retrying',
          );
          await this.sleep(delay);
        }
      }
    }

    throw new DenizliApiError(
      `Failed to fetch ${endpoint} after ${this.retryCount + 1} attempts`,
      endpoint,
      lastError,
    );
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
