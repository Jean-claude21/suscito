import { KeteError } from '@kete/core';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createPace } from '../../platform/pace.ts';
import { type App, json, type Services } from '../../platform/http.ts';
import { type Account, type Accounts, SESSION_DAYS } from './accounts.ts';

const COOKIE = 'suscito_session';

/** Who asks, by their session; null for a visitor. */
export const whoIs = async (accounts: Accounts, c: Context) => {
  const token = getCookie(c, COOKIE);
  return token ? await accounts.bySession(token) : null;
};

export function accountRoutes(
  app: App,
  {
    accounts,
    companies,
    places,
    publicUrl,
    voice,
    sorts,
    log,
  }: Services & { voice: boolean; sorts: boolean },
) {
  const cookie = {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: publicUrl.startsWith('https:'),
    maxAge: SESSION_DAYS * 86_400,
  } as const;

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
  app.post('/auth/sign-up', async (c) => {
    const { token, account } = await accounts.signUp(await json(c));
    setCookie(c, COOKIE, token, cookie);
    return c.json(account, 201);
  });
  // Said before the form is filled in.
  app.get('/auth/door', (c) => c.json({ open: accounts.open }));
  const [byVisitor, byEveryone] = [createPace(5), createPace(60)];
  app.post('/auth/invitation', slow, async (c) => {
    // The last address is written by our own entrance; the others, by whoever asks.
    byVisitor(c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() ?? '');
    byEveryone('');
    await accounts.askIn(await json(c));
    return c.body(null, 204);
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

  const self = async (me: Account) => ({
    ...me,
    companies: await companies.of(me.id),
    machines: await places.seen(me.id),
    /** Whether a sandbox can be asked for. */
    sandbox: places.may(me.email),
    /** Whether one may speak here. */
    voice,
    sorts,
  });
  // A visitor is nobody, which is not an error: the public pages ask it too.
  app.get('/auth/me', async (c) => {
    const me = await whoIs(accounts, c);
    return c.json(me && (await self(me)));
  });

  app.get('/v1/me', async (c) => c.json(await self(c.get('account'))));
  app.post('/v1/me/terms', async (c) => {
    if ((await json(c)).accepted !== true) throw new KeteError('terms_not_accepted');
    await accounts.acceptTerms(c.get('account').id);
    return c.body(null, 204);
  });
  app.post('/v1/me/zone', async (c) => {
    await accounts.setZone(c.get('account').id, (await json(c)).zone);
    return c.body(null, 204);
  });
  app.post('/v1/me/locale', async (c) => {
    await accounts.setLocale(c.get('account').id, (await json(c)).locale);
    return c.body(null, 204);
  });
}
