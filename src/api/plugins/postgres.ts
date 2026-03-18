import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';
import { createDbPool, runMigrations } from '../../db/index.js';
import { DatabaseService } from '../../services/database.js';
import { closeDb } from '../../db/index.js';

declare module 'fastify' {
  interface FastifyInstance {
    db: DatabaseService;
    sql: postgres.Sql;
  }
}

export default fp(async function postgresPlugin(fastify: FastifyInstance) {
  const sql = createDbPool();

  await runMigrations(sql);
  fastify.log.info('PostgreSQL connected and migrations applied');

  const db = new DatabaseService(sql);

  fastify.decorate('sql', sql);
  fastify.decorate('db', db);

  fastify.addHook('onClose', async () => {
    await closeDb();
    fastify.log.info('PostgreSQL disconnected');
  });
});
