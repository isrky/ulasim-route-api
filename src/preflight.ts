import { loadConfig } from './config/index.js';

const config = loadConfig();

interface CheckResult {
  ok: boolean;
  detail: string;
}

async function checkPostgres(): Promise<CheckResult> {
  try {
    const postgres = (await import('postgres')).default;
    const sql = postgres(config.DATABASE_URL, { connect_timeout: 5 });
    const [row] = await sql`SELECT version()`;
    const version = (row?.version as string)?.split(' ').slice(0, 2).join(' ') ?? 'unknown';
    await sql.end();
    return { ok: true, detail: version };
  } catch (err) {
    return { ok: false, detail: String(err).split('\n')[0] ?? String(err) };
  }
}

async function checkRedis(): Promise<CheckResult> {
  try {
    const { Redis } = await import('ioredis');
    const redis = new Redis({
      host: config.REDIS_HOST,
      port: config.REDIS_PORT,
      password: config.REDIS_PASSWORD || undefined,
      db: config.REDIS_DB,
      connectTimeout: 3000,
      maxRetriesPerRequest: 0,
      lazyConnect: true,
    });
    await redis.connect();
    const info = await redis.info('server');
    const versionMatch = info.match(/redis_version:(\S+)/);
    await redis.quit();
    return { ok: true, detail: versionMatch ? `Redis ${versionMatch[1]}` : 'connected' };
  } catch (err) {
    return { ok: false, detail: String(err).split('\n')[0] ?? String(err) };
  }
}

async function checkGraphHopper(): Promise<CheckResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${config.GRAPHHOPPER_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok
      ? { ok: true, detail: 'healthy' }
      : { ok: false, detail: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, detail: String(err).split('\n')[0] ?? String(err) };
  }
}

const CHECKS = [
  {
    name: 'PostgreSQL',
    check: checkPostgres,
    required: true,
    hint: 'docker compose up -d postgres && docker compose logs postgres',
  },
  {
    name: 'Redis',
    check: checkRedis,
    required: true,
    hint: 'devbox run redis:start',
  },
  {
    name: 'GraphHopper',
    check: checkGraphHopper,
    required: false,
    hint: 'docker compose up -d graphhopper (opsiyonel, Haversine fallback kullanilir)',
  },
];

async function main(): Promise<void> {
  console.log('\n  Denizli Ulasim API - Preflight Check\n');
  console.log(`  DATABASE_URL:    ${config.DATABASE_URL.replace(/:[^@]+@/, ':***@')}`);
  console.log(`  REDIS:           ${config.REDIS_HOST}:${config.REDIS_PORT}`);
  console.log(`  GRAPHHOPPER_URL: ${config.GRAPHHOPPER_URL}`);
  console.log('');

  let allOk = true;

  for (const { name, check, required, hint } of CHECKS) {
    process.stdout.write(`  ${required ? '●' : '○'} ${name.padEnd(14)} ... `);
    const result = await check();

    if (result.ok) {
      console.log(`\x1b[32mOK\x1b[0m  (${result.detail})`);
    } else if (required) {
      console.log(`\x1b[31mFAIL\x1b[0m`);
      console.log(`    \x1b[2mHata: ${result.detail}\x1b[0m`);
      console.log(`    \x1b[33m→ ${hint}\x1b[0m`);
      allOk = false;
    } else {
      console.log(`\x1b[33mSKIP\x1b[0m (opsiyonel)`);
      console.log(`    \x1b[2m→ ${hint}\x1b[0m`);
    }
  }

  console.log('');

  if (allOk) {
    console.log('  \x1b[32m✓ Tum gerekli servisler hazir. "pnpm dev" ile baslatabilirsin.\x1b[0m\n');
    process.exit(0);
  } else {
    console.log('  \x1b[31m✗ Bazi gerekli servisler erisilemedi. Yukardaki komutlari calistir.\x1b[0m\n');
    process.exit(1);
  }
}

main();
