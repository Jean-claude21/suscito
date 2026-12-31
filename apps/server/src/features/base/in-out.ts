// A table that comes in, and what is shown that goes out.
import { type Entry, everyRecord, folded, ledTo, type Names, Query, toCsv } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  access,
  type App,
  asked,
  id,
  inCompany,
  json,
  me,
  type Services,
} from '../../platform/http.ts';

const Out = Query.omit({ after: true, limit: true, model: true }).extend({
  /** Only these, in this order; without them, every field. */
  fields: z.array(z.string().max(40)).min(1).max(100).optional(),
  lang: z.enum(['fr', 'en']).default('en'),
});
const Named = z.object({
  /** What the file is called: the history says it. */
  name: z.string().trim().max(200).default(''),
  once: z.string().min(1).max(100).optional(),
});

/** Every person and agent of the company. An e-mail names its person too. */
async function everyone(tx: Scoped) {
  const { rows } = await tx.query<{ id: string; name: string; email: string | null }>(
    `select a.id::text as id, a.name, a.email from members m
       join accounts a on a.id = m.account_id where m.company_id = kete_space()
     union all
     select id::text, name, null from agents where deleted_at is null and space_id = kete_space()`,
  );
  return rows;
}
const called = (all: Awaited<ReturnType<typeof everyone>>): Names['who'] => {
  const found = new Map<string, string[]>();
  for (const { id, name, email } of all)
    for (const by of [name, email])
      if (by) found.set(folded(by), [...(found.get(folded(by)) ?? []), id]);
  return found;
};

/** A table is heavier than what one writes by hand. */
export const tableSending = {
  is: (c: Context) => c.req.method === 'POST' && /\/import\/[^/]+(\/look)?$/.test(c.req.path),
  limit: bodyLimit({
    maxSize: 8 * 2 ** 20,
    onError: (c) => c.json({ error: { code: 'table_heavy' } }, 413),
  }),
};

export function inOutRoutes(co: App, { db, engine }: Services) {
  const { base } = engine;
  const here = inCompany(db);
  type Raw = Parameters<typeof base.importing.look>[3];

  co.post('/import/:id/look', async (c) => {
    const raw = (await json(c)) as unknown as Raw;
    return c.json(
      await here(c, async (tx) =>
        base.importing.look(tx, access(c), id(c), raw, called(await everyone(tx))),
      ),
    );
  });
  co.post('/import/:id', async (c) => {
    const raw = await json(c);
    const said = Named.safeParse(raw);
    if (!said.success) throw new KeteError('bad_request');
    const { name, once } = said.data;
    return c.json(
      await here(c, async (tx) =>
        base.importing.bring(
          tx,
          access(c),
          id(c),
          raw as unknown as Raw,
          called(await everyone(tx)),
          { actor: me(c), reason: name, ...(once && { once }) },
        ),
      ),
    );
  });

  co.post('/export/:id', async (c) => {
    const read = Out.safeParse(asked(c, await json(c)));
    if (!read.success) throw new KeteError('bad_request');
    const { fields: only, lang, ...question } = read.data;
    return c.json(
      await here(c, async (tx) => {
        const model = (await base.models(tx, access(c))).find((m) => m.id === id(c));
        if (!model) throw new KeteError('model_unknown', 404);
        const live = model.fields.filter((f) => !f.archived);
        const fields = only ? only.flatMap((key) => live.find((f) => f.key === key) ?? []) : live;
        const records: Entry[] = [];
        const all = everyRecord(base, tx, access(c), { ...question, model: model.id });
        for await (const page of all) records.push(...page);
        const files = ledTo(fields, records, 'file');
        const { rows } = await tx.query<{ id: string; name: string }>(
          `select id::text, title as name from records where id = any($1::uuid[])
             and kete_reaches(kete_reach(), model_id, values, made_by)
           union all
           select id::text, name from files where id = any($2::uuid[]) and space_id = kete_space()`,
          [ledTo(fields, records, 'link'), files],
        );
        const names = new Map([...rows, ...(await everyone(tx))].map((r) => [r.id, r.name]));
        return { n: records.length, csv: toCsv(fields, records, names, lang) };
      }),
    );
  });
}
