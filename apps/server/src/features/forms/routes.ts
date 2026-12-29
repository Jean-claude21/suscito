import { KeteError } from '@kete/core';
import { read } from '@kete/work';
import type { Context } from 'hono';
import { z } from 'zod';
import { type App, id, inCompany, json, may, type Services } from '../../platform/http.ts';
import { createPace } from '../../platform/pace.ts';
import { createForms } from './forms.ts';
import { PublicForm } from './shape.ts';
import { createTickets } from './ticket.ts';

const Saved = z.object({ form: PublicForm, open: z.boolean() });

/** Where a page is opened to people who have no account, by whoever manages. */
export function formRoutes(co: App, { db, engine, hub, publicUrl }: Services) {
  const here = inCompany(db);
  const forms = createForms(engine, publicUrl);
  const page = (c: Context) => {
    const given = z.uuid().safeParse(c.req.param('page'));
    if (!given.success) throw new KeteError('not_found', 404);
    return given.data;
  };
  const told = (company: string) => hub.tell(`company:${company}`, 'menu');
  co.get('/forms', may('manage'), async (c) => c.json(await here(c, forms.openOnes)));
  co.get('/apps/:id/pages/:page/form', may('manage'), async (c) =>
    c.json(await here(c, (tx) => forms.look(tx, id(c), page(c)))),
  );
  co.put('/apps/:id/pages/:page/form', may('manage'), async (c) => {
    const given = read(Saved, await json(c));
    const done = await here(c, async (tx) => {
      await forms.save(tx, { app: id(c), page: page(c), ...given });
      return forms.look(tx, id(c), page(c));
    });
    told(c.get('company'));
    return c.json(done);
  });
  co.post('/apps/:id/pages/:page/form/link', may('manage'), async (c) =>
    c.json(
      await here(c, async (tx) => {
        await forms.renew(tx, id(c), page(c));
        return forms.look(tx, id(c), page(c));
      }),
    ),
  );
}

const Answer = z.object({
  once: z.uuid(),
  ticket: z.string().max(200),
  values: z.record(z.string().max(40), z.unknown()),
  /** Nobody sees this one: only a program fills it. */
  website: z.string().max(500).default(''),
});
/** Characters in all: far more than anyone writes in a form. */
const LONGEST = 40_000;

/** The other side of the link: no account, no company told but the one that asks. */
export function answerRoutes(app: App, services: Services & { secretsKey: string }) {
  const { db, engine, publicUrl, secretsKey } = services;
  const forms = createForms(engine, publicUrl);
  const tickets = createTickets(secretsKey);
  const [byVisitor, byForm] = [createPace(10), createPace(200)];
  /** The last one is written by our own entrance; the others, by whoever asks. */
  const visitor = (c: Context) => c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim();
  const token = (c: Context) => c.req.param('token')!.slice(0, 60);

  app.get('/forms/:token', async (c) => {
    const form = await forms.read(db, token(c));
    c.header('cache-control', 'no-store');
    return c.json({ ...form, ticket: tickets.give(token(c)) });
  });
  app.post('/forms/:token', async (c) => {
    if (!c.req.header('content-type')?.startsWith('application/json'))
      throw new KeteError('forbidden', 403);
    const given = read(Answer, await json(c));
    if (JSON.stringify(given.values).length > LONGEST) throw new KeteError('too_large', 413);
    // Told that all went well: it has no reason to try again otherwise.
    if (given.website) return c.json({ thanks: '' }, 201);
    tickets.check(token(c), given.ticket);
    const from = visitor(c);
    if (from) byVisitor(from);
    byForm(token(c));
    return c.json(await forms.receive(db, token(c), given), 201);
  });
}
