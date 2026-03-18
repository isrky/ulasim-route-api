import type postgres from 'postgres';
import { getLogger } from '../utils/logger.js';

export class DatabaseService {
  constructor(private sql: postgres.Sql) {}

  async upsertStations(
    stations: Array<{
      stationId: number;
      stationName: string;
      lat: number;
      lng: number;
      isActive: boolean;
    }>,
  ): Promise<void> {
    if (stations.length === 0) return;
    const BATCH = 500;

    for (let i = 0; i < stations.length; i += BATCH) {
      const batch = stations.slice(i, i + BATCH);
      await this.sql`
        INSERT INTO stations ${this.sql(
          batch.map((s) => ({
            station_id: s.stationId,
            station_name: s.stationName,
            lat: s.lat,
            lng: s.lng,
            is_active: s.isActive,
          })),
        )}
        ON CONFLICT (station_id) DO UPDATE SET
          station_name = EXCLUDED.station_name,
          lat = EXCLUDED.lat,
          lng = EXCLUDED.lng,
          is_active = EXCLUDED.is_active
      `;
    }
  }

  async upsertRoutes(
    routes: Array<{
      lineCode: string;
      lineNo: number;
      lineName: string;
      shortLineName: string;
    }>,
  ): Promise<void> {
    if (routes.length === 0) return;
    const BATCH = 500;

    for (let i = 0; i < routes.length; i += BATCH) {
      const batch = routes.slice(i, i + BATCH);
      await this.sql`
        INSERT INTO routes ${this.sql(
          batch.map((r) => ({
            line_code: r.lineCode,
            line_no: r.lineNo,
            line_name: r.lineName,
            short_line_name: r.shortLineName,
          })),
        )}
        ON CONFLICT (line_code) DO UPDATE SET
          line_no = EXCLUDED.line_no,
          line_name = EXCLUDED.line_name,
          short_line_name = EXCLUDED.short_line_name
      `;
    }
  }

  async upsertRouteStations(
    lineCode: string,
    stations: Array<{
      stationId: number;
      sequence: number;
      lat: number;
      lng: number;
      sure: string;
    }>,
  ): Promise<void> {
    if (stations.length === 0) return;

    await this.sql`DELETE FROM route_stations WHERE line_code = ${lineCode}`;

    const BATCH = 500;
    for (let i = 0; i < stations.length; i += BATCH) {
      const batch = stations.slice(i, i + BATCH);
      await this.sql`
        INSERT INTO route_stations ${this.sql(
          batch.map((s) => ({
            line_code: lineCode,
            station_id: s.stationId,
            sequence: s.sequence,
            lat: s.lat,
            lng: s.lng,
            sure: s.sure,
          })),
        )}
      `;
    }
  }

  async findNearbyStations(
    lat: number,
    lng: number,
    radiusMeters: number,
  ): Promise<
    Array<{
      stationId: number;
      stationName: string;
      lat: number;
      lng: number;
      distanceMeters: number;
    }>
  > {
    const rows = await this.sql`
      SELECT
        station_id,
        station_name,
        lat,
        lng,
        ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography) AS distance_meters
      FROM stations
      WHERE is_active = true
        AND ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${radiusMeters})
      ORDER BY distance_meters
      LIMIT 100
    `;

    return rows.map((r) => ({
      stationId: r.station_id as number,
      stationName: r.station_name as string,
      lat: r.lat as number,
      lng: r.lng as number,
      distanceMeters: Math.round(r.distance_meters as number),
    }));
  }

  async saveScheduleEntry(
    lineCode: string,
    busTime: string,
    timeOfDay: number,
  ): Promise<boolean> {
    try {
      await this.sql`
        INSERT INTO schedule_entries (line_code, bus_time, time_of_day)
        VALUES (${lineCode}, ${busTime}, ${timeOfDay})
        ON CONFLICT (line_code, bus_time) DO NOTHING
      `;
      return true;
    } catch {
      return false;
    }
  }

  async cleanOldScheduleEntries(retentionDays: number): Promise<number> {
    const result = await this.sql`
      DELETE FROM schedule_entries
      WHERE collected_at < now() - ${retentionDays + ' days'}::interval
    `;
    return result.count;
  }

  async getScheduleHeadways(): Promise<Map<string, number>> {
    const rows = await this.sql`
      SELECT line_code, AVG(gap) AS avg_headway_seconds
      FROM (
        SELECT
          line_code,
          time_of_day,
          LEAD(time_of_day) OVER (PARTITION BY line_code ORDER BY time_of_day) - time_of_day AS gap
        FROM schedule_entries
        WHERE collected_at > now() - interval '7 days'
      ) sub
      WHERE gap IS NOT NULL AND gap > 0 AND gap < 7200
      GROUP BY line_code
    `;

    const headways = new Map<string, number>();
    for (const row of rows) {
      headways.set(row.line_code as string, Math.round(row.avg_headway_seconds as number));
    }
    return headways;
  }

  async getScheduleEntryCount(): Promise<number> {
    const [row] = await this.sql`SELECT COUNT(*)::int AS count FROM schedule_entries`;
    return (row?.count as number) ?? 0;
  }

  async saveLearnedTime(edgeKey: string, seconds: number, sampleCount: number): Promise<void> {
    await this.sql`
      INSERT INTO learned_travel_times (edge_key, seconds, sample_count, updated_at)
      VALUES (${edgeKey}, ${seconds}, ${sampleCount}, now())
      ON CONFLICT (edge_key) DO UPDATE SET
        seconds = EXCLUDED.seconds,
        sample_count = EXCLUDED.sample_count,
        updated_at = now()
    `;
  }

  async getLearnedTimes(): Promise<Map<string, { seconds: number; sampleCount: number }>> {
    const rows = await this.sql`SELECT edge_key, seconds, sample_count FROM learned_travel_times`;
    const map = new Map<string, { seconds: number; sampleCount: number }>();
    for (const row of rows) {
      map.set(row.edge_key as string, {
        seconds: row.seconds as number,
        sampleCount: row.sample_count as number,
      });
    }
    return map;
  }

  async saveMeta(key: string, value: string): Promise<void> {
    await this.sql`
      INSERT INTO meta (key, value, updated_at)
      VALUES (${key}, ${value}, now())
      ON CONFLICT (key) DO UPDATE SET
        value = EXCLUDED.value,
        updated_at = now()
    `;
  }

  async getMeta(key: string): Promise<string | null> {
    const [row] = await this.sql`SELECT value FROM meta WHERE key = ${key}`;
    return (row?.value as string) ?? null;
  }

  async getAllMeta(): Promise<Record<string, string>> {
    const rows = await this.sql`SELECT key, value FROM meta`;
    const result: Record<string, string> = {};
    for (const row of rows) {
      result[row.key as string] = row.value as string;
    }
    return result;
  }

  async saveLearnedTimeBatch(
    entries: Array<{ edgeKey: string; seconds: number; sampleCount: number }>,
  ): Promise<void> {
    if (entries.length === 0) return;
    const log = getLogger();
    const BATCH = 500;

    for (let i = 0; i < entries.length; i += BATCH) {
      const batch = entries.slice(i, i + BATCH);
      await this.sql`
        INSERT INTO learned_travel_times ${this.sql(
          batch.map((e) => ({
            edge_key: e.edgeKey,
            seconds: e.seconds,
            sample_count: e.sampleCount,
            updated_at: new Date(),
          })),
        )}
        ON CONFLICT (edge_key) DO UPDATE SET
          seconds = EXCLUDED.seconds,
          sample_count = EXCLUDED.sample_count,
          updated_at = now()
      `;
    }

    log.debug({ count: entries.length }, 'Learned travel times persisted');
  }
}
