import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { BASE_MIGRATIONS } from '@kete/base';
import {
  bypassesRowLevelSecurity,
  CORE_MIGRATIONS,
  createDatabase,
  runMigrations,
} from '@kete/core';
import { WORK_MIGRATIONS } from '@kete/work';
import { loadConfig } from './config.ts';
import { httpMailer, localMailer } from './mail.ts';
import { loadPages } from './pages.ts';
import { createServer } from './server.ts';

const config = loadConfig(process.env);
const log = (message: string, error?: unknown) =>
  console.log(
    JSON.stringify({ at: new Date(), message, ...(error ? { error: String(error) } : {}) }),
  );

const owner = createDatabase(config.DATABASE_OWNER_URL ?? config.DATABASE_URL);
await runMigrations(owner, [
  CORE_MIGRATIONS,
  BASE_MIGRATIONS,
  WORK_MIGRATIONS,
  { scope: 'app', dir: join(import.meta.dirname, '../migrations') },
]);
await owner.end();

const db = createDatabase(config.DATABASE_URL, (error) => log('database', error));
if (await bypassesRowLevelSecurity(db)) {
  if (config.NODE_ENV === 'production') throw new Error('DATABASE_URL bypasses row level security');
  log('warning: this database role sees every row');
}
if (!config.MAIL_KEY && config.NODE_ENV === 'production') throw new Error('MAIL_KEY is missing');
const mailer = config.MAIL_KEY
  ? httpMailer(config.MAIL_KEY, config.MAIL_FROM)
  : localMailer((mail) => log(`mail kept here for ${mail.to}: ${mail.text}`));

const pages = await loadPages(join(import.meta.dirname, '../../web/dist'));
if (!pages) log('no screens here: build apps/web to have them');
const { app, engine } = createServer({
  ...(pages ? { pages } : {}),
  db,
  mailer,
  publicUrl: config.PUBLIC_URL,
  version: config.APP_VERSION,
  log,
});
await engine.start();
const http = serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => log(`open on ${port}`));

process.once('SIGTERM', async () => {
  engine.stop();
  http.close();
  await engine.settle();
  await db.end();
  process.exit(0);
});
