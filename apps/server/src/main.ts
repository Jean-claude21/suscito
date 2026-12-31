import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { createCopies } from '@kete/copies';
import { bypassesRowLevelSecurity, createDatabase, runMigrations } from '@kete/core';
import { diskStore } from '@kete/files';
import { loadConfig } from './platform/config.ts';
import { httpMailer, localMailer } from './platform/mail.ts';
import { httpMailIn } from './platform/mail-in.ts';
import { twoWays } from './platform/line.ts';
import { httpReader } from './platform/reader.ts';
import { httpVoice } from './platform/voice.ts';
import { loadPages } from './platform/pages.ts';
import { httpSandbox } from './features/machines/index.ts';
import { MIGRATIONS } from './migrations.ts';
import { createServer } from './server.ts';

const config = loadConfig(process.env);
const log = (message: string, error?: unknown) =>
  console.log(
    JSON.stringify({ at: new Date(), message, ...(error ? { error: String(error) } : {}) }),
  );

const owner = createDatabase(config.DATABASE_OWNER_URL ?? config.DATABASE_URL);
await runMigrations(owner, MIGRATIONS);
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

const { MAIL_IN_DOMAIN: domain, MAIL_IN_SECRET: secret, MAIL_IN_KEY: mailInKey } = config;
const mailIn = domain && secret && mailInKey && httpMailIn({ domain, secret, key: mailInKey });

if (!config.SECRETS_KEY && config.NODE_ENV === 'production')
  throw new Error('SECRETS_KEY is missing');
if (!config.FILES_DIR && config.NODE_ENV === 'production') throw new Error('FILES_DIR is missing');
const store = diskStore(config.FILES_DIR ?? join(import.meta.dirname, '../../../.data/files'));

const { COPIES_DIR: dir, COPIES_KEY: seals } = config;
if (!(dir && seals) && config.NODE_ENV === 'production')
  throw new Error('COPIES_DIR or COPIES_KEY is missing');
const copies =
  dir && seals
    ? createCopies({ url: config.DATABASE_OWNER_URL ?? config.DATABASE_URL, dir, seals, log })
    : undefined;

const pages = await loadPages(join(import.meta.dirname, '../../web/dist'));
if (!pages) log('no screens here: build apps/web to have them');
const machine = await readFile(join(import.meta.dirname, '../../machine/dist/machine.tgz')).catch(
  () => undefined,
);
if (!machine) log('no machine package here: build apps/machine to have it');
const { SANDBOX_URL: url, SANDBOX_KEY: key, SANDBOX_TEMPLATE: template } = config;
const addresses = (list = '') =>
  list
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
const invited = addresses(config.SANDBOX_FOR);
const { VOICE_KEY: voiceKey, VOICE_NAME: name, VOICE_EAR: ear, VOICE_MOUTH: mouth } = config;
const models = config.VOICE_MODELS.split(/[\s,]+/).filter(Boolean);
const readerKey = config.READER_KEY ?? voiceKey;
const { app, engine, places, calling } = createServer({
  ...(pages ? { pages } : {}),
  ...(machine ? { machine } : {}),
  ...(machine && url && key && template
    ? {
        sandbox: httpSandbox({ url, key, template }),
        sandboxFor: (email: string) => invited.includes(email.toLowerCase()),
      }
    : {}),
  ...(voiceKey ? { voice: httpVoice({ key: voiceKey, models, name, ear, mouth }) } : {}),
  ...(readerKey ? { reader: httpReader({ key: readerKey, model: config.READER_MODEL }) } : {}),
  voiceSeconds: config.VOICE_MINUTES * 60,
  db,
  // At home only: what is connected there is worth no key of its own.
  secretsKey: config.SECRETS_KEY ?? Buffer.alloc(32, 'suscito').toString('base64'),
  mailer,
  mailFrom: config.MAIL_FROM,
  ...(mailIn ? { mailIn } : {}),
  store,
  ...(copies ? { copies } : {}),
  signUpFor: addresses(config.SIGN_UP_FOR),
  publicUrl: config.PUBLIC_URL,
  version: config.APP_VERSION,
  log,
});
await engine.start();
await copies?.start();
// Late enough for the server this one replaces to be gone.
setTimeout(() => void places.resume().catch((e: unknown) => log('resume', e)), 60_000).unref();
const http = serve({ fetch: app.fetch, port: config.PORT, websocket: twoWays() }, ({ port }) =>
  log(`open on ${port}`),
);

process.once('SIGTERM', async () => {
  engine.stop();
  copies?.stop();
  await calling.stop();
  http.close();
  // What waits on a sandbox is not waited for: the next server takes it up.
  await engine.settle();
  await db.end();
  process.exit(0);
});
