import { ACCESS_NAMES, type Allowed } from './access.ts';
import { type Entry, everyRecord, toCsv } from '@kete/base';
import { type Database, inSpace, inSystem, KeteError, type Scoped, toErrorBody } from '@kete/core';
import { FILE_SIZE, type FilePlace, isShown } from '@kete/files';
import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import { type Account, type Accounts, SESSION_DAYS } from './accounts.ts';
import { ACCESS, type Companies, type Role } from './companies.ts';
import { createDoor } from './door.ts';
import type { Engine } from './engine.ts';
import type { Hub } from './hub.ts';
import { installStarter } from './starter.ts';
import type { Pages } from './pages.ts';
import type { Places } from './places.ts';

export interface AppOptions {
  db: Database;
  engine: Engine;
  accounts: Accounts;
  companies: Companies;
  places: Places;
  hub: Hub;
  publicUrl: string;
  version: string;
  /** The screens, when this server also gives them. */
  pages?: Pages;
  machine?: Uint8Array;
  log(message: string, error?: unknown): void;
}
type Env = { Variables: { account: Account; company: string; role: Role } };

const COOKIE = 'suscito_session';
const SEND = /^\/v1\/c\/[^/]+\/files$/;
const Attached = z.array(z.uuid()).max(10).default([]);
/** What a file may be attached to by itself; to a message, it goes with the message. */
const Place = z.templateLiteral([z.enum(['agent', 'case']), ':', z.uuid()]);
const Incoming = z.object({
  /** The sender's own id for it: the same message received twice counts once. */
  id: z.string().min(1).max(150).optional(),
  from: z.string().trim().min(1).max(300),
  subject: z.string().trim().max(500).default(''),
  text: z.string().trim().min(1).max(20_000),
  case: z.uuid().optional(),
});

export function createApp(options: AppOptions) {
  const { db, engine, accounts, companies, places, hub, publicUrl, version, log } = options;
  const { base, files, work, tools } = engine;
  const app = new Hono<Env>();
  const origin = new URL(publicUrl).origin;
  const cookie = {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: publicUrl.startsWith('https:'),
    maxAge: SESSION_DAYS * 86_400,
  } as const;

  app.onError((error, c) => {
    const { status, body } = toErrorBody(error);
    if (status >= 500) log(`${c.req.method} ${c.req.routePath}`, error);
    return c.json(body, status as 400);
  });
  app.notFound((c) => c.json({ error: { code: 'not_found' } }, 404));
  const small = bodyLimit({ maxSize: 2 ** 20 });
  const large = bodyLimit({
    maxSize: FILE_SIZE,
    async onError(c) {
      // Answered before the end, a sender sees a cut line and not the reason: it is heard out, a little.
      let left = 5 * FILE_SIZE;
      const body = c.req.raw.body?.getReader();
      while (body && left > 0) {
        const { done, value } = await body.read().catch(() => ({ done: true, value: undefined }));
        if (done) break;
        left -= value!.length;
      }
      return c.json({ error: { code: 'file_too_large' } }, 413);
    },
  });
  /** The one address that takes bytes. */
  const sends = (c: Context) => c.req.method === 'POST' && SEND.test(c.req.path);
  app.use((c, next) => (sends(c) ? large : small)(c, next));
  app.use(async (c, next) => {
    await next();
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'no-referrer');
    c.header('x-frame-options', 'DENY');
  });

  app.get('/health', (c) => c.json({ ok: true, version }));
  app.get('/health/db', async (c) => {
    await db.query('select 1');
    return c.json({ ok: true });
  });

  const json = async (c: Context) =>
    ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  // ---- people. A write must come from our own pages: another site can send neither JSON nor our origin.
  const own: MiddlewareHandler = async (c, next) => {
    if (c.req.method !== 'GET') {
      const from = c.req.header('origin');
      const type = sends(c) ? 'application/octet-stream' : 'application/json';
      if (!c.req.header('content-type')?.startsWith(type) || (from && from !== origin))
        throw new KeteError('forbidden', 403);
    }
    await next();
  };
  /** Slows down whoever tries many passwords or addresses from one place. In memory. */
  const tries = new Map<string, { n: number; until: number }>();
  const slow: MiddlewareHandler = async (c, next) => {
    const now = Date.now();
    if (tries.size > 5000) for (const [k, t] of tries) if (t.until < now) tries.delete(k);
    const key = String((await json(c)).email ?? '')
      .toLowerCase()
      .slice(0, 254);
    const t = tries.get(key);
    if (t && t.until > now && t.n >= 10) throw new KeteError('too_many_tries', 429);
    tries.set(key, t && t.until > now ? { ...t, n: t.n + 1 } : { n: 1, until: now + 15 * 60_000 });
    await next();
    if (c.res.ok && c.req.path === '/auth/sign-in') tries.delete(key);
  };
  app.use('/auth/*', own);
  app.use('/v1/*', own);
  app.post('/auth/sign-up', async (c) => {
    const { token, account } = await accounts.signUp(await json(c));
    setCookie(c, COOKIE, token, cookie);
    return c.json(account, 201);
  });
  app.post('/auth/sign-in', slow, async (c) => {
    const { token, account } = await accounts.signIn(await json(c));
    setCookie(c, COOKIE, token, cookie);
    return c.json(account);
  });
  app.post('/auth/sign-out', async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) await accounts.signOut(token);
    deleteCookie(c, COOKIE, { path: '/' });
    return c.body(null, 204);
  });
  app.post('/auth/forgot', slow, async (c) => {
    // The same answer, at once, whether the address is known or not.
    accounts.forgot(await json(c)).catch((error) => log('reset mail', error));
    return c.body(null, 204);
  });
  app.post('/auth/reset', async (c) => {
    await accounts.reset(await json(c));
    return c.body(null, 204);
  });

  const id = (c: Context) => {
    const read = z.uuid().safeParse(c.req.param('id'));
    if (!read.success) throw new KeteError('not_found', 404);
    return read.data;
  };
  const signedIn = async (c: Context) => {
    const token = getCookie(c, COOKIE);
    return token ? await accounts.bySession(token) : null;
  };
  const self = async (me: Account) => ({
    ...me,
    companies: await companies.of(me.id),
    machines: await places.seen(me.id),
    /** Whether a sandbox can be asked for. */
    sandbox: places.may(me.email),
  });
  // A visitor is nobody, which is not an error: the public pages ask it too.
  app.get('/auth/me', async (c) => {
    const me = await signedIn(c);
    return c.json(me && (await self(me)));
  });

  app.use('/v1/*', async (c, next) => {
    const account = await signedIn(c);
    if (!account) throw new KeteError('unauthenticated', 401);
    if (!account.terms && !['/v1/me', '/v1/me/terms'].includes(c.req.path))
      throw new KeteError('terms_not_accepted', 403);
    c.set('account', account);
    await next();
  });
  app.get('/v1/me', async (c) => c.json(await self(c.get('account'))));
  app.post('/v1/me/terms', async (c) => {
    if ((await json(c)).accepted !== true) throw new KeteError('terms_not_accepted');
    await accounts.acceptTerms(c.get('account').id);
    return c.body(null, 204);
  });
  app.post('/v1/me/locale', async (c) => {
    await accounts.setLocale(c.get('account').id, (await json(c)).locale);
    return c.body(null, 204);
  });
  /** The one line that connects a machine, the same on every system. */
  const withCommand = <T extends { token: string }>(made: T) => ({
    ...made,
    command: `npx -y "${publicUrl}/machine.tgz?v=${version.slice(0, 12)}" ${publicUrl} ${made.token}`,
  });
  app.post('/v1/me/machines', async (c) => {
    const { kind, name } = await json(c);
    const me = c.get('account');
    return c.json(
      kind === 'sandbox' ? await places.addSandbox(me) : withCommand(await places.add(me.id, name)),
      201,
    );
  });
  app.post('/v1/me/machines/:id/key', async (c) =>
    c.json(withCommand(await places.newKey(c.get('account').id, id(c))), 201),
  );
  app.post('/v1/me/machines/:id/retry', async (c) => {
    await places.retry(c.get('account').id, id(c));
    return c.body(null, 204);
  });
  app.post('/v1/me/machines/:id/sign-in', async (c) => {
    await places.signIn(c.get('account').id, id(c), (await json(c)).program);
    return c.body(null, 204);
  });
  app.get('/v1/me/machines/:id/sign-in', async (c) =>
    c.json(await places.signingIn(c.get('account').id, id(c))),
  );
  app.delete('/v1/me/machines/:id', async (c) => {
    await places.remove(c.get('account').id, id(c));
    return c.body(null, 204);
  });
  app.post('/v1/companies', async (c) =>
    c.json(await companies.create(c.get('account'), (await json(c)).name), 201),
  );
  app.post('/v1/join', async (c) =>
    c.json({ company: await companies.join(c.get('account'), (await json(c)).token) }),
  );

  // ---- one company
  const co = new Hono<Env>();
  co.use(async (c, next) => {
    const company = c.req.param('company')!;
    c.set('role', await companies.role(company, c.get('account').id));
    c.set('company', company);
    await next();
  });
  /** What a role may do, besides what the base allows it. */
  const may =
    (what: Allowed): MiddlewareHandler<Env> =>
    async (c, next) => {
      if (!ACCESS_NAMES[what].includes(c.get('role'))) throw new KeteError('not_allowed', 403);
      await next();
    };
  const here = <T>(c: Context<Env>, job: (tx: Scoped) => Promise<T>) =>
    inSpace(db, c.get('company'), job);
  const access = (c: Context<Env>) => ACCESS[c.get('role')];
  const me = (c: Context<Env>) => ({ kind: 'person', id: c.get('account').id }) as const;

  co.get('/events', (c) =>
    streamSSE(c, async (stream) => {
      const person = c.get('account').id;
      const queue: string[] = [];
      let wake = () => {};
      const heard = (e: string) => {
        if (!queue.includes(e)) queue.push(e);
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

  co.get('/members', async (c) => c.json(await companies.members(c.get('company'))));
  co.post('/members', may('manage'), async (c) =>
    c.json(
      { link: await companies.invite(c.get('company'), c.get('account'), await json(c)) },
      201,
    ),
  );
  co.post('/members/:id', async (c) => {
    const body = await json(c);
    const self = id(c) === c.get('account').id;
    // Everyone says when they are away; only who manages changes a role.
    if (c.get('role') !== 'admin' && (!self || 'role' in body))
      throw new KeteError('not_allowed', 403);
    await companies.setMember(c.get('company'), id(c), body);
    return c.body(null, 204);
  });
  co.delete('/members/:id', async (c) => {
    if (c.get('role') !== 'admin' && id(c) !== c.get('account').id)
      throw new KeteError('not_allowed', 403);
    // Their agents would lose the machine that makes them think.
    const held = await here(c, (tx) => work.agents(tx));
    if (held.some((a) => a.owner === id(c))) throw new KeteError('member_has_agents', 409);
    await companies.remove(c.get('company'), id(c));
    return c.body(null, 204);
  });
  co.post('/door', may('manage'), async (c) =>
    c.json({ url: await companies.openDoor(c.get('company')) }, 201),
  );

  // the base
  co.get('/models', async (c) => c.json(await here(c, (tx) => base.models(tx, access(c)))));
  co.post('/records/list', async (c) => {
    const query = (await json(c)) as Parameters<typeof base.list>[2];
    return c.json(await here(c, (tx) => base.list(tx, access(c), query)));
  });
  co.get('/records/:id', async (c) =>
    c.json(await here(c, (tx) => base.get(tx, access(c), id(c)))),
  );
  co.get('/search', async (c) =>
    c.json(await here(c, (tx) => base.search(tx, access(c), c.req.query('q') ?? ''))),
  );
  co.post('/changes', async (c) => {
    const { ops, reason, once } = (await json(c)) as unknown as Parameters<typeof base.write>[2];
    return c.json(
      await here(c, (tx) =>
        base.write(tx, access(c), {
          actor: me(c),
          via: 'app',
          ops,
          ...(reason ? { reason } : {}),
          ...(once ? { once } : {}),
        }),
      ),
    );
  });
  co.get('/changes', async (c) => {
    const { record, before } = c.req.query();
    return c.json(
      await here(c, (tx) =>
        base.history(tx, access(c), {
          ...(record ? { record } : {}),
          ...(before ? { before } : {}),
        }),
      ),
    );
  });
  co.post('/changes/:id/undo', async (c) =>
    c.json(await here(c, (tx) => base.undo(tx, access(c), id(c), me(c)))),
  );
  co.get('/export/:id', async (c) => {
    const { model, csv } = await here(c, async (tx) => {
      const model = (await base.models(tx, access(c))).find((m) => m.id === id(c));
      if (!model) throw new KeteError('model_unknown', 404);
      const records: Entry[] = [];
      for await (const page of everyRecord(base, tx, access(c), model.id)) records.push(...page);
      const links = model.fields.flatMap((f) =>
        f.kind === 'link'
          ? records.flatMap((r) => (r.values[f.key] ?? []) as string | string[])
          : [],
      );
      const { rows } = await tx.query<{ id: string; title: string }>(
        'select id, title from records where id = any($1::uuid[])',
        [links],
      );
      return { model, csv: toCsv(model, records, new Map(rows.map((r) => [r.id, r.title]))) };
    });
    const name = encodeURIComponent(`${model.name}.csv`);
    return c.body(csv, 200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename*=UTF-8''${name}`,
    });
  });

  // the files
  const place = (raw: string | undefined): FilePlace => {
    const read = Place.safeParse(raw);
    if (!read.success) throw new KeteError('bad_request');
    const [kind = '', at = ''] = read.data.split(':');
    return { kind, id: at };
  };
  /** What an agent keeps for good is part of who it is: it is for who manages. */
  const mayPlace = (c: Context<Env>, { kind }: FilePlace) => {
    if (!ACCESS_NAMES[kind === 'case' ? 'work' : 'manage'].includes(c.get('role')))
      throw new KeteError('not_allowed', 403);
  };
  co.post('/files', may('work'), async (c) => {
    const on = c.req.query('on') ? place(c.req.query('on')) : null;
    if (on) mayPlace(c, on);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const file = await here(c, async (tx) => {
      const made = await files.add(tx, { name: c.req.query('name') ?? '', bytes, actor: me(c) });
      if (on) await files.attach(tx, [made.id], [on]);
      return made;
    });
    if (on) hub.tell(`company:${c.get('company')}`, 'files');
    return c.json(file, 201);
  });
  co.get('/files', async (c) =>
    c.json(await here(c, (tx) => files.on(tx, [place(c.req.query('on'))]))),
  );
  co.get('/files/:id', async (c) => {
    const { file, bytes } = await here(c, async (tx) => ({
      file: await files.get(tx, id(c)),
      bytes: await files.bytes(tx, id(c)),
    }));
    const shown = isShown(file.type) && c.req.query('download') === undefined;
    const type = /^text\/|json$/.test(file.type) ? 'text/plain; charset=utf-8' : file.type;
    return c.body(bytes, 200, {
      'content-type': shown ? type : 'application/octet-stream',
      'content-disposition': `${shown ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      // Nothing in it can run nor call. The reader of PDF of a browser needs to be let in.
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'${file.type === 'application/pdf' ? '' : '; sandbox'}`,
      'cache-control': 'private, max-age=86400',
    });
  });
  co.delete('/files/:id', async (c) => {
    const on = place(c.req.query('on'));
    mayPlace(c, on);
    await here(c, (tx) => files.detach(tx, id(c), on));
    hub.tell(`company:${c.get('company')}`, 'files');
    return c.body(null, 204);
  });

  // the work
  co.get('/work', async (c) =>
    c.json(
      await here(c, async (tx) => ({
        agents: await work.agents(tx),
        attributions: await work.attributions(tx),
        actions: work.actions,
        busy: await work.busy(tx),
      })),
    ),
  );
  co.get('/recent', async (c) => c.json(await here(c, (tx) => work.recent(tx))));
  /** Fills an empty company with a first loop, ready to try. */
  co.post('/starter', may('manage'), async (c) => {
    const { id: owner, locale } = c.get('account');
    await here(c, (tx) => installStarter(tx, engine, owner, locale));
    return c.body(null, 201);
  });
  /** An agent thinks with someone's subscription: only they, or no one, decide of it. */
  co.post('/agents', may('manage'), async (c) => {
    const { id: known, definition } = await json(c);
    const owner = known
      ? await here(c, async (tx) => (await work.agent(tx, String(known))).owner)
      : c.get('account').id;
    const input = {
      owner,
      definition: definition as never,
      ...(known ? { id: String(known) } : {}),
    };
    return c.json(await here(c, (tx) => work.saveAgent(tx, input)));
  });
  co.delete('/agents/:id', may('manage'), async (c) => {
    await here(c, (tx) => work.removeAgent(tx, id(c)));
    return c.body(null, 204);
  });
  co.post('/attributions', may('manage'), async (c) => {
    const input = (await json(c)) as Parameters<typeof work.saveAttribution>[1];
    const holder = input.definition?.holder;
    if (holder?.kind === 'person') {
      const role = await companies.role(c.get('company'), holder.id).catch(() => null);
      if (!role || role === 'reader') throw new KeteError('bad_holder', 400);
    }
    return c.json(await here(c, (tx) => work.saveAttribution(tx, input)));
  });
  co.delete('/attributions/:id', may('manage'), async (c) => {
    await here(c, (tx) => work.removeAttribution(tx, id(c)));
    return c.body(null, 204);
  });
  co.get('/cases', async (c) => {
    const { state, kind, before } = c.req.query();
    const filter = {
      ...(state ? { state } : {}),
      ...(kind ? { kind } : {}),
      ...(before ? { before } : {}),
    };
    return c.json(await here(c, (tx) => work.cases(tx, filter)));
  });
  co.get('/cases/:id', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const story = await work.story(tx, id(c));
        return {
          ...story,
          files: await files.on(tx, [
            { kind: 'case', id: story.case.id },
            ...story.messages.map((m) => ({ kind: 'message', id: m.id })),
            ...story.runs.map((r) => ({ kind: 'run', id: r.id })),
          ]),
        };
      }),
    ),
  );
  /** A message of a person, with what they join to it. */
  async function say(c: Context<Env>, tx: Scoped, to: string, text: string, joined: string[]) {
    const said = await work.say(tx, { case: to, actor: me(c), text, bare: joined.length > 0 });
    await files.attach(tx, joined, [
      { kind: 'case', id: to },
      { kind: 'message', id: said.id },
    ]);
    return said;
  }
  const joinedTo = (body: Record<string, unknown>) => {
    const read = Attached.safeParse(body.files);
    if (!read.success) throw new KeteError('too_many_files');
    return read.data;
  };
  /** A message written or pasted here enters by the same way as one from outside. */
  co.post('/messages', may('work'), async (c) => {
    const read = Incoming.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_message');
    return c.json({ case: await receive(c.get('company'), read.data) }, 201);
  });
  co.post('/talks', may('work'), async (c) => {
    const body = await json(c);
    const { agent, text } = body;
    const said = String(text ?? '').trim();
    const joined = joinedTo(body);
    if (!(said || joined.length) || !z.uuid().safeParse(agent).success)
      throw new KeteError('empty_message');
    return c.json(
      await here(c, async (tx) => {
        const talk = await work.openCase(tx, {
          title: said.slice(0, 80) || (await files.get(tx, joined[0]!)).name,
          by: me(c),
          talkTo: String(agent),
        });
        await say(c, tx, talk.id, said, joined);
        return talk;
      }),
      201,
    );
  });
  co.post('/cases/:id/say', may('work'), async (c) => {
    const body = await json(c);
    const joined = joinedTo(body);
    return c.json(await here(c, (tx) => say(c, tx, id(c), String(body.text ?? ''), joined)), 201);
  });
  co.post('/cases/:id', may('work'), async (c) => {
    const read = z
      .object({
        title: z.string().max(200).optional(),
        state: z.enum(['open', 'closed']).optional(),
      })
      .safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_request');
    const { title, state } = read.data;
    await here(c, (tx) =>
      work.setCase(tx, id(c), { ...(title ? { title } : {}), ...(state ? { state } : {}) }),
    );
    return c.body(null, 204);
  });
  co.post('/cases/:id/replan', may('manage'), async (c) => {
    await here(c, (tx) => work.replan(tx, id(c)));
    return c.body(null, 204);
  });
  co.get('/requests', async (c) => {
    const mine = c.req.query('mine') ? { person: c.get('account').id } : {};
    return c.json(await here(c, (tx) => work.requests(tx, { ...mine, state: 'open' })));
  });
  co.get('/requests/:id', async (c) => c.json(await here(c, (tx) => work.request(tx, id(c)))));
  co.post('/requests/:id', may('work'), async (c) => {
    const read = z
      .object({
        do: z.enum(['accept', 'refuse', 'reply', 'retry', 'skip']),
        text: z.string().max(4000).optional(),
        values: z.record(z.string(), z.unknown()).optional(),
      })
      .safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_answer');
    const { text, values, do: what } = read.data;
    await here(c, async (tx) => {
      const asked = await work.request(tx, id(c));
      // It was put to someone: they answer, or who manages the company.
      if (asked.person !== c.get('account').id && c.get('role') !== 'admin')
        throw new KeteError('not_yours', 403);
      await work.answer(tx, asked.id, me(c), access(c), {
        do: what,
        ...(text ? { text } : {}),
        ...(values ? { values } : {}),
      });
    });
    return c.body(null, 204);
  });

  // Mounting copies the routes: only once they are all there.
  app.route('/v1/c/:company', co);

  // ---- messages from outside
  app.post('/in/:token', async (c) => {
    const company = await companies.byDoor(c.req.param('token'));
    const read = Incoming.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_message');
    return c.json({ case: await receive(company, read.data) }, 202);
  });
  async function receive(space: string, m: z.infer<typeof Incoming>): Promise<string> {
    return inSpace(db, space, async (tx) => {
      const once = m.id ? `message:${m.id}` : undefined;
      if (once) {
        await tx.query('select pg_advisory_xact_lock(hashtextextended($1 || $2, 1))', [
          space,
          once,
        ]);
        const known = await tx.query<{ id: string }>(
          'select case_id as id from facts where once = $1',
          [once],
        );
        if (known.rows[0]) return known.rows[0].id;
      }
      const mark = /\[([0-9a-f]{8})\]/.exec(m.subject)?.[1];
      let found = m.case;
      if (!found && mark) {
        // The mark alone is not proof: the sender must be someone this case already wrote to. An
        // answer can come before the sending itself is noted as done.
        const { rows } = await tx.query<{ id: string }>(
          `select c.id from cases c where c.kind = 'case' and left(c.id::text, 8) = $1 and exists (
             select 1 from actions a where a.case_id = c.id and a.state in ('doing', 'done', 'unsure')
               and position(lower(a.input ->> 'to') in lower($2)) > 0) limit 1`,
          [mark, m.from],
        );
        found = rows[0]?.id;
      }
      const by = { kind: 'system', id: 'message' } as const;
      const target =
        found ?? (await work.openCase(tx, { title: m.subject || m.text.slice(0, 80), by })).id;
      await work.publish(tx, {
        case: target,
        name: 'message',
        values: { from: m.from, subject: m.subject, text: m.text },
        by,
        outside: true,
        ...(once ? { once } : {}),
      });
      return target;
    });
  }

  // ---- machines
  app.post(
    '/mcp',
    createDoor(db, engine, (space, at, tool) => hub.tell(`company:${space}`, `step:${at}:${tool}`)),
  );
  const machine = (c: Context) =>
    places.byToken(/^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1] ?? '');
  const names = (said: unknown) =>
    String(said ?? '')
      .split(',')
      .filter((name) => /^[a-z][a-z0-9-]{0,39}$/.test(name))
      .slice(0, 8);
  if (options.machine)
    app.get('/machine.tgz', (c) =>
      c.body(options.machine as Uint8Array<ArrayBuffer>, 200, {
        'content-type': 'application/gzip',
      }),
    );
  app.get('/machine/events', async (c) => {
    const place = await machine(c);
    await places.arrived(place, names(c.req.query('agents')), names(c.req.query('out')));
    return streamSSE(c, async (stream) => {
      // Its version, then what became ready while it was away.
      const queue = [`version:${version}`, 'work'];
      let wake = () => {};
      const heard = (e: string) => {
        if (!queue.includes(e)) queue.push(e);
        wake();
      };
      const off = [
        hub.listen(`machine:${place.id}`, heard),
        hub.listen(`machines:${place.owner}`, heard),
      ];
      // Their open pages show that it is here, then that it left.
      hub.tell(`person:${place.owner}`, 'machine');
      const left = () => {
        off.splice(0).forEach((stop) => stop());
        hub.tell(`person:${place.owner}`, 'machine');
        wake();
      };
      stream.onAbort(left);
      await pump(stream, queue, (w) => (wake = w));
      left();
    });
  });
  app.post('/machine/sign-in', async (c) => {
    places.signInSaid(await machine(c), await json(c));
    return c.body(null, 204);
  });
  app.post('/machine/claim', async (c) => {
    const place = await machine(c);
    const { owner } = place;
    const { programs, busy } = z
      .object({ programs: z.array(z.string().max(40)).max(8), busy: z.boolean() })
      .parse(await json(c));
    // With no program able to work, it only says that it is there.
    const claim = async () =>
      programs.length
        ? inSystem(db, (tx) => work.claim(tx, owner, { place: place.id, programs }))
        : null;
    const got = await claim().catch((error: unknown) => {
      if (error instanceof KeteError && error.code === 'busy') return null;
      throw error;
    });
    places.busy(place, busy || !!got);
    if (!got) return c.body(null, 204);
    hub.tell(`company:${got.space}`, `case:${got.run.case}`);
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ locale: string }>('select locale from accounts where id = $1', [owner]),
    );
    const language = rows[0]?.locale === 'en' ? 'English' : 'French';
    const today = new Date().toISOString().slice(0, 10);
    const prompt = await inSpace(db, got.space, async (tx) =>
      tools.instructions(await work.current(tx, got.run.id), today, language),
    );
    const program = await inSpace(
      db,
      got.space,
      async (tx) => (await work.agent(tx, got.run.agent!)).definition.thinks?.program,
    );
    return c.json({
      run: got.run.id,
      ...(program && { program }),
      space: got.space,
      prompt,
      door: { url: `${publicUrl}/mcp`, token: got.token },
    });
  });
  const End = z.object({
    space: z.uuid(),
    how: z.enum(['done', 'limit', 'signed_out', 'error']),
    said: z.string().max(40_000).default(''),
    until: z.coerce.date().optional(),
    problem: z.string().max(1000).optional(),
  });
  app.post('/machine/runs/:id/end', async (c) => {
    const place = await machine(c);
    const read = End.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_request');
    const { space, how, said, until, problem } = read.data;
    const elsewhere = (how === 'limit' || how === 'signed_out') && (await places.another(place));
    await inSpace(db, space, async (tx) => {
      const { rows } = await tx.query<{ owner: string; thinks?: object }>(
        `select r.owner, a.definition -> 'thinks' as thinks
         from runs r join agents a on a.id = r.agent_id where r.id = $1`,
        [id(c)],
      );
      const tied = !!rows[0]?.thinks && Object.keys(rows[0].thinks).length > 0;
      if (rows[0]?.owner !== place.owner) throw new KeteError('run_unknown', 404);
      await work.finish(tx, id(c), {
        how: how === 'signed_out' ? 'limit' : how,
        said,
        // Signed out: it waits, and starts again as soon as the machine comes back.
        ...(elsewhere && !tied
          ? { until: new Date() }
          : how === 'signed_out'
            ? { until: new Date(Date.now() + 86_400_000) }
            : until
              ? { until }
              : {}),
        ...(problem ? { problem } : {}),
      });
    });
    if (how === 'signed_out') await places.signedOut(place);
    return c.body(null, 204);
  });

  // ---- the screens
  app.notFound((c) => {
    const page = c.req.method === 'GET' ? options.pages?.(c.req.path) : undefined;
    return page ?? c.json({ error: { code: 'not_found' } }, 404);
  });

  return app;
}

/** Sends what is heard, and a sign of life now and then, from memory only. */
async function pump(
  stream: { aborted: boolean; closed: boolean; writeSSE(m: { data: string }): Promise<void> },
  queue: string[],
  onWait: (wake: () => void) => void,
) {
  await stream.writeSSE({ data: 'hello' });
  while (!stream.aborted && !stream.closed) {
    const next = queue.shift();
    if (next === 'leave') return;
    if (next) {
      await stream.writeSSE({ data: next });
      continue;
    }
    let timer: NodeJS.Timeout | undefined;
    await new Promise<void>((ok) => {
      onWait(ok);
      timer = setTimeout(() => {
        queue.push('alive');
        ok();
      }, 25_000);
    });
    clearTimeout(timer);
  }
}
