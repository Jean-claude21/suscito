import { type Database, inSpace, KeteError } from '@kete/core';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Asked, Env } from '../../platform/http.ts';
import { reachFor } from './levels.ts';
import { memberIn } from './rights.ts';

/** Who manages looks at a company as someone else sees it: these addresses only read. */
const READS =
  /^(members|work|goals|bets|reviews|lessons|absences?|history|review|recent|cases|requests|models|records|search|changes|blocks|views|boards|files|links|rights|menu|tools|mail|letters|export|said)(\/|$)/;
const ASKS = /^records\/(list|summary)$/;
const within = (c: Asked) => c.req.path.split('/').slice(4).join('/');
const looks = (c: Asked) =>
  c.req.method === 'GET'
    ? READS.test(within(c)) && !within(c).endsWith('/call')
    : c.req.method === 'POST' && ASKS.test(within(c));

/** The door of a company: whoever is not in it learns nothing, not even that it exists. */
export const enter =
  (db: Database): MiddlewareHandler<Env> =>
  async (c, next) => {
    const company = c.req.param('company')!;
    const unknown = () => new KeteError('company_unknown', 404);
    if (!z.uuid().safeParse(company).success) throw unknown();
    const account = c.get('account');
    const as = c.req.header('x-see-as');
    const { me, other } = await inSpace(db, company, async (tx) => ({
      me: await memberIn(tx, account.id),
      other: as ? await memberIn(tx, as) : null,
    }));
    if (!me) throw unknown();
    if (as) {
      if (me.role !== 'admin' || !looks(c)) throw new KeteError('not_allowed', 403);
      if (!other) throw new KeteError('nobody', 404);
      c.set('account', { ...account, id: as });
    }
    const { role, limit } = other ?? me;
    c.set('company', company);
    c.set('role', role);
    c.set('limit', limit);
    c.set('reach', reachFor(limit));
    // Whoever looks through their eyes never reads what is private to them.
    c.set('viewer', as ? `as:${as}` : account.id);
    await next();
  };
