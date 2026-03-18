import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';
import { createDbPool, runMigrations } from '../../db/index.js';
import { DatabaseService } from '../../services/database.js';
import { closeDb } from '../../db/index.js';
import { getConfig } from '../../config/index.js';

declare module 'fastify' {
  interface FastifyInstance {
    db: DatabaseService;
    sql: postgres.Sql;
  }
}

export default fp(async function postgresPlugin(fastify: FastifyInstance) {
  const config = getConfig();
  const masked = config.DATABASE_URL.replace(/:[^@]+@/, ':***@');

  fastify.log.info({ url: masked }, 'Connecting to PostgreSQL...');

  let sql: postgres.Sql;
  try {
    sql = createDbPool();
    await sql`SELECT 1`;
  } catch (err) {
    const msg = String(err);
    if (msg.includes('ECONNREFUSED')) {
      throw new Error(
        `PostgreSQL baglantisi reddedildi (${masked}).\n` +
        `  → "docker compose up -d postgres" calistir ve container'in healthy oldugunu kontrol et.\n` +
        `  → "docker compose logs postgres" ile loglara bak.\n` +
        `  → "pnpm check" ile tum servisleri kontrol et.`,
      );
    }
    if (msg.includes('authentication') || msg.includes('password')) {
      throw new Error(
        `PostgreSQL kimlik dogrulama hatasi (${masked}).\n` +
        `  → .env'deki DATABASE_URL ile docker-compose.yml'deki POSTGRES_USER/POSTGRES_PASS eslesiyor mu kontrol et.\n` +
        `  → Volume'u silip tekrar olustur: "docker compose down -v && docker compose up -d postgres"`,
      );
    }
    throw new Error(`PostgreSQL baglanti hatasi: ${msg}`);
  }

  try {
    await runMigrations(sql);
  } catch (err) {
    throw new Error(
      `PostgreSQL migration hatasi: ${String(err)}\n` +
      `  → PostGIS extension yuklu mu? kartoza/postgis image kullanildigini kontrol et.`,
    );
  }

  fastify.log.info('PostgreSQL connected and migrations applied');

  const db = new DatabaseService(sql);
  fastify.decorate('sql', sql);
  fastify.decorate('db', db);

  fastify.addHook('onClose', async () => {
    await closeDb();
    fastify.log.info('PostgreSQL disconnected');
  });
});
