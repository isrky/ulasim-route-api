import type { RoutePattern, StopNode, TransferEdge } from './types.js';

export class TransitGraph {
  private stops = new Map<number, StopNode>();
  private routes = new Map<string, RoutePattern>();
  private transfers = new Map<number, TransferEdge[]>();
  /** stationId -> list of lineCode that serve it */
  private stopRoutes = new Map<number, Set<string>>();
  /** lineCode -> index in route pattern's stop list, keyed by stationId */
  private routeStopIndex = new Map<string, Map<number, number>>();

  setStop(stop: StopNode): void {
    this.stops.set(stop.stationId, stop);
  }

  getStop(stationId: number): StopNode | undefined {
    return this.stops.get(stationId);
  }

  get allStops(): Map<number, StopNode> {
    return this.stops;
  }

  setRoute(route: RoutePattern): void {
    this.routes.set(route.lineCode, route);

    const idx = new Map<number, number>();
    for (let i = 0; i < route.stops.length; i++) {
      const stop = route.stops[i]!;
      idx.set(stop.stationId, i);

      let routeSet = this.stopRoutes.get(stop.stationId);
      if (!routeSet) {
        routeSet = new Set();
        this.stopRoutes.set(stop.stationId, routeSet);
      }
      routeSet.add(route.lineCode);
    }
    this.routeStopIndex.set(route.lineCode, idx);
  }

  getRoute(lineCode: string): RoutePattern | undefined {
    return this.routes.get(lineCode);
  }

  get allRoutes(): Map<string, RoutePattern> {
    return this.routes;
  }

  getRoutesForStop(stationId: number): string[] {
    return Array.from(this.stopRoutes.get(stationId) ?? []);
  }

  getStopIndexInRoute(lineCode: string, stationId: number): number | undefined {
    return this.routeStopIndex.get(lineCode)?.get(stationId);
  }

  setTransfers(stationId: number, edges: TransferEdge[]): void {
    this.transfers.set(stationId, edges);
  }

  getTransfers(stationId: number): TransferEdge[] {
    return this.transfers.get(stationId) ?? [];
  }

  get stopCount(): number {
    return this.stops.size;
  }

  get routeCount(): number {
    return this.routes.size;
  }

  get transferEdgeCount(): number {
    let count = 0;
    for (const edges of this.transfers.values()) {
      count += edges.length;
    }
    return count;
  }
}
