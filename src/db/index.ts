import postgres from 'postgres';
import { getConfig } from '../config/index.js';
import { getLogger } from '../utils/logger.js';

let _sql: postgres.Sql | null = null;

export function createDbPool(): postgres.Sql {
  if (_sql) return _sql;

  const config = getConfig();
  _sql = postgres(config.DATABASE_URL, {
    max: 10,
    idle_timeout: 30,
    connect_timeout: 10,
    transform: { undefined: null },
  });

  return _sql;
}

export function getDb(): postgres.Sql {
  if (!_sql) throw new Error('Database pool not initialized. Call createDbPool() first.');
  return _sql;
}

export async function closeDb(): Promise<void> {
  if (_sql) {
    await _sql.end();
    _sql = null;
    getLogger().info('Database pool closed');
  }
}

export async function runMigrations(sql: postgres.Sql): Promise<void> {
  const log = getLogger();
  log.info('Running database migrations...');

  await sql.unsafe(`
    CREATE EXTENSION IF NOT EXISTS postgis;

    CREATE TABLE IF NOT EXISTS stations (
      station_id   INTEGER PRIMARY KEY,
      station_name TEXT NOT NULL,
      lat          DOUBLE PRECISION NOT NULL,
      lng          DOUBLE PRECISION NOT NULL,
      is_active    BOOLEAN DEFAULT true,
      geom         GEOMETRY(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint(lng, lat), 4326)) STORED
    );
    CREATE INDEX IF NOT EXISTS idx_stations_geom ON stations USING GIST(geom);
    CREATE INDEX IF NOT EXISTS idx_stations_active ON stations(is_active);

    CREATE TABLE IF NOT EXISTS routes (
      line_code       TEXT PRIMARY KEY,
      line_no         INTEGER NOT NULL,
      line_name       TEXT NOT NULL,
      short_line_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS route_stations (
      line_code  TEXT NOT NULL REFERENCES routes(line_code) ON DELETE CASCADE,
      station_id INTEGER NOT NULL REFERENCES stations(station_id) ON DELETE CASCADE,
      sequence   INTEGER NOT NULL,
      lat        DOUBLE PRECISION NOT NULL,
      lng        DOUBLE PRECISION NOT NULL,
      sure       TEXT,
      PRIMARY KEY (line_code, sequence)
    );
    CREATE INDEX IF NOT EXISTS idx_route_stations_station ON route_stations(station_id);

    CREATE TABLE IF NOT EXISTS schedule_entries (
      id           SERIAL PRIMARY KEY,
      line_code    TEXT NOT NULL,
      bus_time     TEXT NOT NULL,
      time_of_day  INTEGER NOT NULL,
      collected_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(line_code, bus_time)
    );
    CREATE INDEX IF NOT EXISTS idx_schedule_line_time ON schedule_entries(line_code, time_of_day);

    CREATE TABLE IF NOT EXISTS learned_travel_times (
      edge_key     TEXT PRIMARY KEY,
      seconds      INTEGER NOT NULL,
      sample_count INTEGER DEFAULT 1,
      updated_at   TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS meta (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT now()
    );
  `);

  log.info('Database migrations complete');
}
