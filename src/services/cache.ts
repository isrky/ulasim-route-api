import type { Redis } from 'ioredis';

const KEY_PREFIX = 'denizli:';

/**
 * Redis-only cache for short-lived data (live bus positions, bus arrivals).
 * Persistent data (routes, stations, schedule, meta) lives in PostgreSQL.
 */
export class CacheService {
  private redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async setJSON<T>(key: string, data: T, ttlSeconds?: number): Promise<void> {
    const fullKey = KEY_PREFIX + key;
    const json = JSON.stringify(data);
    if (ttlSeconds) {
      await this.redis.setex(fullKey, ttlSeconds, json);
    } else {
      await this.redis.set(fullKey, json);
    }
  }

  async getJSON<T>(key: string): Promise<T | null> {
    const fullKey = KEY_PREFIX + key;
    const raw = await this.redis.get(fullKey);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  }
}
