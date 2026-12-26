import { KeteError, type Scoped } from '@kete/core';
import { read, TeamDefinition } from '@kete/work';
import { z } from 'zod';
import {
  access,
  type App,
  type Asked,
  id,
  idsIn,
  inCompany,
  json,
  may,
  me,
  type Services,
} from '../../platform/http.ts';

const Attached = z.array(z.uuid()).max(10).default([]);

/** Agents and attributions, cases and talks, and what is asked to people. */
export function workRoutes(co: App, { db, engine, companies, hub }: Services) {
  const { files, work } = engine;
  const here = inCompany(db);
  /** Who does what has changed: every open screen shows it. */
  const changed = (c: Asked) => hub.tell(`company:${c.get('company')}`, 'work');
  co.get('/work', async (c) =>
    c.json(
      await here(c, async (tx) => ({
        agents: await work.agents(tx),
        teams: await work.teams(tx),
        attributions: await work.attributions(tx),
        actions: work.actions,
        busy: await work.busy(tx),
      })),
    ),
  );
  co.get('/recent', async (c) => c.json(await here(c, (tx) => work.recent(tx))));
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
    const saved = await here(c, (tx) => work.saveAgent(tx, input));
    changed(c);
    return c.json(saved);
  });
  co.delete('/agents/:id', may('manage'), async (c) => {
    await here(c, async (tx) => {
      await work.removeAgent(tx, id(c));
      await files.clear(tx, { kind: 'agent', id: id(c) });
    });
    changed(c);
    return c.body(null, 204);
  });
  co.post('/teams', may('manage'), async (c) => {
    const { id: known, definition } = read(
      z.object({ id: z.uuid().optional(), definition: TeamDefinition }),
      await json(c),
    );
    const present = new Set((await companies.members(c.get('company'))).map((m) => m.id));
    if (definition.members.some((m) => m.kind === 'person' && !present.has(m.id)))
      throw new KeteError('bad_holder', 400);
    const saved = await here(c, (tx) =>
      work.saveTeam(tx, { definition, ...(known ? { id: known } : {}) }),
    );
    changed(c);
    return c.json(saved);
  });
  co.delete('/teams/:id', may('manage'), async (c) => {
    await here(c, async (tx) => {
      await work.removeTeam(tx, id(c));
      await files.clear(tx, { kind: 'team', id: id(c) });
    });
    changed(c);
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
    const agents = idsIn(c.req.query('agents'));
    const filter = {
      ...(state ? { state } : {}),
      ...(kind ? { kind } : {}),
      ...(before ? { before } : {}),
      ...(agents ? { agents } : {}),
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
  async function say(c: Asked, tx: Scoped, to: string, text: string, joined: string[]) {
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
}
