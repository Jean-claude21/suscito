import type { Copies } from '@kete/copies';
import { KeteError, toErrorBody } from '@kete/core';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { streamSSE } from 'hono/streaming';
import { accountRoutes, whoIs } from './features/accounts/index.ts';
import { baseRoutes, tableSending } from './features/base/index.ts';
import { menuRoutes } from './features/menu/index.ts';
import { enter, rightRoutes } from './features/rights/index.ts';
import { absenceRoutes } from './features/absences/index.ts';
import { historyRoutes, watching } from './features/history/index.ts';
import { companyRoutes, joinRoutes } from './features/companies/index.ts';
import { fileRoutes, fileSending } from './features/files/index.ts';
import { paperRoutes } from './features/papers/index.ts';
import { viewRoutes } from './features/views/index.ts';
import { appRoutes } from './features/apps/index.ts';
import { companyModelRoutes } from './features/company-models/index.ts';
import { answerRoutes, formRoutes } from './features/forms/index.ts';
import { allowRoutes, assistantRoutes, oauthRoutes } from './features/assistants/index.ts';
import { noticeRoutes } from './features/notices/index.ts';
import { deviceRoutes } from './features/devices/index.ts';
import { machineRoutes, ownMachineRoutes } from './features/machines/index.ts';
import { doorRoutes, messageRoutes } from './features/messages/index.ts';
import { briefingRoutes } from './features/briefings/index.ts';
import { talkRoutes } from './features/talks/index.ts';
import { type FetchSkill, skillRoutes } from './features/skills/index.ts';
import { capRoutes } from './features/caps/index.ts';
import { trustRoutes } from './features/trust/index.ts';
import { draftRoutes } from './features/drafts/index.ts';
import { betRoutes, goalRoutes, reviewRoutes } from './features/goals/index.ts';
import { workRoutes } from './features/work/index.ts';
import { toolBack, toolRoutes } from './features/tools/index.ts';
import { type Calling, callRoutes } from './features/calls/index.ts';
import type { Mailer } from './platform/mail.ts';
import type { Reader } from './platform/reader.ts';
import type { Voice } from './platform/voice.ts';
import type { Env, Services } from './platform/http.ts';
import { pump } from './platform/line.ts';
import type { Pages } from './platform/pages.ts';

export interface AppOptions extends Services {
  secretsKey: string;
  /** The screens, when this server also gives them. */
  pages?: Pages;
  machine?: Uint8Array;
  voice?: Voice;
  mailer: Mailer;
  reader?: Reader;
  voiceSeconds: number;
  calling: Calling;
  /** Reads a skill where a link leads. */
  fetchSkill: FetchSkill;
  /** How this application describes itself to the services people connect. */
  card: object;
  copies?: Pick<Copies, 'state'>;
}

/** Asking whether it is there changes nothing either. */
const READS = new Set(['GET', 'HEAD']);

/** Puts the features together: who may enter, then what each one answers. */
export function createApp(options: AppOptions) {
  const { db, accounts, hub, publicUrl, version, log } = options;
  const app = new Hono<Env>();
  const origin = new URL(publicUrl).origin;

  app.onError((error, c) => {
    const { status, body } = toErrorBody(error);
    if (status >= 500) log(`${c.req.method} ${c.req.routePath}`, error);
    return c.json(body, status as 400);
  });
  app.notFound((c) => c.json({ error: { code: 'not_found' } }, 404));
  const small = bodyLimit({
    maxSize: 2 ** 20,
    onError: (c) => c.json({ error: { code: 'too_large' } }, 413),
  });
  app.use((c, next) => {
    const limit = [fileSending, tableSending].find((heavy) => heavy.is(c))?.limit ?? small;
    return limit(c, next);
  });
  app.use(async (c, next) => {
    await next();
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'no-referrer');
    c.header('x-frame-options', 'DENY');
    c.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    // A call and a dictation need the microphone. Nothing else is asked for.
    c.header(
      'permissions-policy',
      'microphone=(self), camera=(), geolocation=(), payment=(), usb=()',
    );
  });

  app.get('/health', (c) => c.json({ ok: true, version }));
  app.get('/health/db', async (c) => {
    await db.query('select 1');
    return c.json({ ok: true });
  });

  // Whoever watches is told when a night went by without a copy. The database is not asked.
  app.get('/health/copies', async (c) => {
    const { ok, last } = (await options.copies?.state()) ?? { ok: false, last: null };
    return c.json({ ok, last }, ok ? 200 : 503);
  });

  // A write must come from our own pages: another site can send neither JSON nor our origin.
  const own: MiddlewareHandler = async (c, next) => {
    if (!READS.has(c.req.method)) {
      const from = c.req.header('origin');
      const type = fileSending.is(c) ? 'application/octet-stream' : 'application/json';
      if (!c.req.header('content-type')?.startsWith(type) || (from && from !== origin))
        throw new KeteError('forbidden', 403);
    }
    await next();
  };
  app.use('/auth/*', own);
  app.use('/v1/*', own);
  app.use('/v1/*', async (c, next) => {
    const account = await whoIs(accounts, c);
    if (!account) throw new KeteError('unauthenticated', 401);
    if (!account.terms && !['/v1/me', '/v1/me/terms'].includes(c.req.path))
      throw new KeteError('terms_not_accepted', 403);
    c.set('account', account);
    await next();
  });
  accountRoutes(app, { ...options, voice: !!options.voice, sorts: !!options.reader });
  ownMachineRoutes(app, options);
  deviceRoutes(app, options);
  noticeRoutes(app, options);
  allowRoutes(app, options);
  joinRoutes(app, options);

  // One company: whoever is not in it finds nothing there.
  const co = new Hono<Env>();
  co.use(enter(db));
  co.get('/events', (c) =>
    streamSSE(c, async (stream) => {
      const person = c.get('account').id;
      const queue: string[] = [];
      let wake = () => {};
      const heard = (e: string) => {
        // Of what is being written, only the last state counts.
        const same = e.startsWith('saying:') ? e.split(':', 3).join(':') : undefined;
        const old = same ? queue.findIndex((q) => q.startsWith(same)) : -1;
        if (old >= 0) queue[old] = e;
        else if (!queue.includes(e)) queue.push(e);
        wake();
      };
      const off = [
        hub.listen(`company:${c.get('company')}`, heard),
        hub.listen(`person:${person}`, heard),
      ];
      stream.onAbort(() => {
        off.forEach((stop) => stop());
        wake();
      });
      await pump(stream, queue, (w) => (wake = w));
    }),
  );

  co.use(watching(options));
  companyRoutes(co, options);
  absenceRoutes(co, options);
  historyRoutes(co, options);
  rightRoutes(co, options);
  menuRoutes(co, options);
  baseRoutes(co, options);
  viewRoutes(co, options);
  fileRoutes(co, options);
  paperRoutes(co, options);
  workRoutes(co, options);
  goalRoutes(co, options);
  betRoutes(co, options);
  reviewRoutes(co, options);
  skillRoutes(co, options);
  trustRoutes(co, options);
  capRoutes(co, options);
  draftRoutes(co, options);
  talkRoutes(co, options);
  callRoutes(co, options);
  messageRoutes(co, options);
  toolRoutes(co, options);
  briefingRoutes(co, options);
  appRoutes(co, options);
  companyModelRoutes(co, options);
  formRoutes(co, options);
  assistantRoutes(co, options);
  // Mounting copies the routes: only once they are all there.
  app.route('/v1/c/:company', co);

  oauthRoutes(app, options);
  doorRoutes(app, options);
  answerRoutes(app, options);
  toolBack(app, options);
  machineRoutes(app, options);

  // ---- the screens
  app.notFound((c) => {
    const page = READS.has(c.req.method)
      ? options.pages?.(c.req.path, c.req.header('range'))
      : undefined;
    return page ?? c.json({ error: { code: 'not_found' } }, 404);
  });

  return app;
}
