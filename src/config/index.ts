import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DATABASE_URL: z.string().default('postgres://denizli:denizli_dev@localhost:5432/denizli_ulasim'),

  GRAPHHOPPER_URL: z.string().default('http://localhost:8989'),

  REDIS_HOST: z.string().default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().default(''),
  REDIS_DB: z.coerce.number().default(0),

  DENIZLI_API_BASE_URL: z
    .string()
    .default('https://ulasim.denizli.bel.tr/UlasimBackend/api/Calc'),
  DENIZLI_API_TIMEOUT: z.coerce.number().default(10_000),
  DENIZLI_API_RETRY_COUNT: z.coerce.number().default(3),
  DENIZLI_API_RETRY_DELAY: z.coerce.number().default(1000),

  SYNC_LIVE_INTERVAL_MS: z.coerce.number().default(30_000),
  SYNC_STATIC_INTERVAL_MS: z.coerce.number().default(86_400_000),
  SYNC_SCHEDULE_INTERVAL_MS: z.coerce.number().default(600_000),
  SCHEDULE_RETENTION_DAYS: z.coerce.number().default(7),

  MAX_TRANSFERS: z.coerce.number().default(2),
  MAX_WALKING_DISTANCE_M: z.coerce.number().default(500),
  WALKING_SPEED_KMH: z.coerce.number().default(4.5),
  DEFAULT_BUS_SPEED_KMH: z.coerce.number().default(18),
  OUTER_BUS_SPEED_KMH: z.coerce.number().default(25),
  STOP_DWELL_TIME_S: z.coerce.number().default(30),
  MAX_BAG_SIZE: z.coerce.number().default(5),
  MAX_JOURNEY_RESULTS: z.coerce.number().default(8),
  DEFAULT_HEADWAY_S: z.coerce.number().default(900),
});

export type Config = z.infer<typeof envSchema>;

let _config: Config | null = null;

export function loadConfig(): Config {
  if (_config) return _config;
  _config = envSchema.parse(process.env);
  return _config;
}

export function getConfig(): Config {
  if (!_config) throw new Error('Config not loaded. Call loadConfig() first.');
  return _config;
}
