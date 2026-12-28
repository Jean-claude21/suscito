import { afterCommit, inSpace, KeteError, type Scoped } from '@kete/core';
import { filesOf, type Piece } from '@kete/pieces';
import { type Ask, ProjectDefinition, read, Someone, TeamDefinition } from '@kete/work';
import { z } from 'zod';
import {
  access,
  allowed,
  type App,
  type Asked,
  id,
  idsIn,
  inCompany,
  json,
  may,
  mayAct,
  me,
  type Services,
} from '../../platform/http.ts';

import { forgetRights, setRight } from '../rights/index.ts';

const Attached = z.array(z.uuid()).max(10).default([]);

/** Agents and attributions, cases and talks, and what is asked to people. */
export function workRoutes(co: App, { db, engine, companies, hub }: Services) {
  const { base, files, work } = engine;
  const here = inCompany(db);
  /** Once it is known that someone may do it: what follows from it may reach further than they see. */
  const beyond = <T>(c: Asked, job: (tx: Scoped) => Promise<T>) =>
    inSpace(db, c.get('company'), job);
  /** Who does what has changed: every open screen shows it. */
  const changed = (c: Asked) => hub.tell(`company:${c.get('company')}`, 'work');
  const learned = (c: Asked) => hub.tell(`company:${c.get('company')}`, 'lessons');
  // That an agent is at work is for all to see; on what, only for those it concerns.
  co.get('/work', async (c) =>
    c.json(
      await beyond(c, async (tx) => ({
        agents: await work.agents(tx),
        teams: await work.teams(tx),
        projects: await work.projects(tx),
        attributions: await work.attributions(tx),
        actions: work.actions,
        busy: await work.busy(tx),
      })),
    ),
  );
  /** What agents keep in mind. */
  co.get('/lessons', async (c) => c.json(await here(c, (tx) => work.lessons(tx))));
  co.post('/lessons', may('manage'), async (c) => {
    const said = z
      .object({ id: z.uuid().optional(), text: z.string(), agent: z.uuid().nullable() })
      .parse(await json(c));
    const made = await here(c, (tx) => work.saveLesson(tx, me(c), said));
    learned(c);
    return c.json({ id: made }, 201);
  });
  co.delete('/lessons/:id', may('manage'), async (c) => {
    await here(c, (tx) => work.forget(tx, id(c), me(c)));
    learned(c);
    return c.body(null, 204);
  });
  /** How the agents did. What a private conversation is called is only for those in it. */
  co.get('/review', async (c) => c.json(await here(c, (tx) => work.review(tx, c.req.query()))));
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
      await forgetRights(tx, id(c));
      await files.clear(tx, { kind: 'agent', id: id(c) });
    });
    changed(c);
    return c.body(null, 204);
  });
  /** People are known to the company only. */
  async function areThere(c: Asked, who: { kind: string; id: string }[]) {
    const present = new Set((await companies.members(c.get('company'))).map((m) => m.id));
    if (who.some((m) => m.kind === 'person' && !present.has(m.id)))
      throw new KeteError('bad_holder', 400);
  }
  /**
   * Who leads a team shapes it: its aim, its roles and who holds them. Who is in it, and where it stands,
   * open pages to people: that is for who manages.
   */
  async function mayShape(
    c: Asked,
    team: string | undefined,
    next: TeamDefinition,
    parent: unknown,
  ) {
    if (allowed(c, 'manage')) return;
    const was = (await here(c, (tx) => work.teams(tx))).find((t) => t.id === team);
    const same = (a: { id: string }[], b: { id: string }[]) =>
      a.length === b.length && a.every((m) => b.some((o) => o.id === m.id));
    if (
      !was ||
      was.definition.lead !== c.get('account').id ||
      next.lead !== was.definition.lead ||
      next.name !== was.definition.name ||
      !same(next.members, was.definition.members) ||
      (parent !== undefined && parent !== was.parent)
    )
      throw new KeteError('not_allowed', 403);
  }
  co.post('/teams', may('work'), async (c) => {
    const {
      id: known,
      definition,
      parent,
    } = read(
      z.object({
        id: z.uuid().optional(),
        definition: TeamDefinition,
        parent: z.uuid().nullable().optional(),
      }),
      await json(c),
    );
    await mayShape(c, known, definition, parent);
    await areThere(c, definition.members);
    const readers = new Set(
      (await companies.members(c.get('company'))).flatMap((m) => (m.role === 'reader' ? m.id : [])),
    );
    const saved = await here(c, async (tx) => {
      const team = await work.saveTeam(tx, { definition, parent, ...(known ? { id: known } : {}) });
      // A role brings what it answers for: who only reads cannot do it.
      const held = (await work.attributions(tx)).filter((a) => a.team === team.id);
      if (held.some((a) => readers.has(a.definition.holder.id)))
        throw new KeteError('bad_holder', 400);
      return team;
    });
    changed(c);
    return c.json(saved);
  });
  co.delete('/teams/:id', may('manage'), async (c) => {
    await here(c, async (tx) => {
      await work.removeTeam(tx, id(c));
      await forgetRights(tx, id(c));
      await files.clear(tx, { kind: 'team', id: id(c) });
    });
    changed(c);
    return c.body(null, 204);
  });
  /** A project opens nothing to anyone: whoever leads it changes all of it. Only who manages begins one. */
  co.post('/projects', may('work'), async (c) => {
    const input = read(
      z.object({ id: z.uuid().optional(), definition: ProjectDefinition }),
      await json(c),
    );
    if (!allowed(c, 'manage')) {
      const was = (await here(c, (tx) => work.projects(tx))).find((p) => p.id === input.id);
      if (was?.definition.lead !== c.get('account').id) throw new KeteError('not_allowed', 403);
    }
    await areThere(c, input.definition.members);
    const { id: known, definition } = input;
    const saved = await here(c, (tx) =>
      work.saveProject(tx, { definition, ...(known ? { id: known } : {}) }),
    );
    changed(c);
    return c.json(saved);
  });
  co.put('/projects/:id/steps/:step', may('work'), async (c) => {
    const { done } = read(z.object({ done: z.boolean() }), await json(c));
    const by = allowed(c, 'manage') ? undefined : c.get('account').id;
    const step = read(z.uuid(), c.req.param('step'));
    return c.json(await here(c, (tx) => work.tickStep(tx, id(c), step, done, by)));
  });
  co.delete('/projects/:id', may('manage'), async (c) => {
    await here(c, (tx) => work.removeProject(tx, id(c)));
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
    const { team, role } = read(
      z.object({ team: z.uuid().nullable().optional(), role: z.uuid().nullable().optional() }),
      input,
    );
    const saved = await here(c, (tx) => work.saveAttribution(tx, { ...input, team, role }));
    changed(c);
    return c.json(saved);
  });
  co.delete('/attributions/:id', may('manage'), async (c) => {
    await here(c, (tx) => work.removeAttribution(tx, id(c)));
    changed(c);
    return c.body(null, 204);
  });
  co.post('/attributions/:id/start', may('work'), async (c) =>
    c.json(
      {
        case: await here(c, async (tx) => {
          await mayAct(c, tx);
          return work.startNow(tx, id(c), me(c));
        }),
      },
      201,
    ),
  );
  /** What it can be tried with, and what was tried before. */
  co.get('/attributions/:id/trials', may('manage'), async (c) =>
    c.json(
      await here(c, async (tx) => ({
        examples: await work.examples(tx, id(c)),
        trials: await work.cases(tx, { kind: 'trial', tries: id(c), limit: 10 }),
      })),
    ),
  );
  co.post('/attributions/:id/trials', may('manage'), async (c) => {
    const given = await json(c);
    const made = await here(c, async (tx) => {
      const trial = await work.tryOut(tx, id(c), me(c), given);
      // What came with the message is read there too.
      const { facts } = await work.story(tx, trial);
      const came = facts.flatMap((f) =>
        Array.isArray(f.values.files) ? (f.values.files as string[]) : [],
      );
      for (const file of came)
        await files.attach(tx, [file], [{ kind: 'case', id: trial }]).catch((error: unknown) => {
          // Deleted since: the message is still worth a trial.
          if (!(error instanceof KeteError)) throw error;
        });
      return trial;
    });
    return c.json({ case: made }, 201);
  });
  co.get('/cases', async (c) => {
    const { state, kind, before, person } = c.req.query();
    const agents = idsIn(c.req.query('agents'));
    const filter = {
      ...(state ? { state } : {}),
      ...(kind ? { kind } : {}),
      ...(before ? { before } : {}),
      ...(agents ? { agents } : {}),
      ...(person ? { pair: [c.get('account').id, person] as [string, string] } : {}),
      ...(c.req.query('mine') ? { member: c.get('account').id } : {}),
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
    await mayAct(c, tx, to);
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
  /**
   * Opens a talk: with one agent, a new one each time, that begins with words; with one person, the
   * one that lasts; with several, a group; with a team or on a record, the one it has.
   */
  const Opened = z.object({
    with: z.array(Someone).max(60).default([]),
    team: z.uuid().optional(),
    record: z.uuid().optional(),
    title: z.string().max(200).optional(),
    /** To speak with it: the first words come after. */
    call: z.boolean().default(false),
    group: z.boolean().optional(),
    text: z.string().max(40_000).default(''),
  });
  co.post('/talks', may('work'), async (c) => {
    const body = await json(c);
    const input = read(Opened, body);
    const { team, record, title, group } = input;
    const joined = joinedTo(body);
    const said = input.text.trim();
    await areThere(c, input.with);
    const alone =
      !team && !record && !group && input.with.length === 1 && input.with[0]!.kind === 'agent';
    if (alone && !input.call && !(said || joined.length)) throw new KeteError('empty_message');
    return c.json(
      await here(c, async (tx) => {
        if (record) await base.get(tx, access(c), record);
        const named =
          title ??
          (alone
            ? said.slice(0, 80) || (joined[0] ? (await files.get(tx, joined[0])).name : '')
            : '');
        const talk = await work.open(
          tx,
          record
            ? { by: me(c), record }
            : team
              ? { by: me(c), team }
              : { by: me(c), with: input.with, title: named, group },
        );
        if (said || joined.length) await say(c, tx, talk.id, said, joined);
        if (team) changed(c);
        return talk;
      }),
      201,
    );
  });
  co.post('/cases/:id/members', may('work'), async (c) => {
    const { members } = read(z.object({ members: z.array(Someone).max(60) }), await json(c));
    await areThere(c, members);
    // Who changes it stays in it: to go, one leaves.
    await here(c, (tx) => work.setMembers(tx, id(c), [me(c), ...members]));
    return c.body(null, 204);
  });
  /** Who answers when nobody is named. */
  co.post('/cases/:id/lead', may('work'), async (c) => {
    const { lead } = read(
      z.object({ lead: z.union([z.uuid(), z.literal('none')]) }),
      await json(c),
    );
    await here(c, (tx) => work.setLead(tx, id(c), lead));
    return c.body(null, 204);
  });
  /** Several could answer, or someone elsewhere: a person says who. */
  co.post('/cases/:id/messages/:message/choose', may('work'), async (c) => {
    const { agent } = read(z.object({ agent: z.uuid() }), await json(c));
    const message = z.uuid().parse(c.req.param('message'));
    await here(c, (tx) => work.chooseAgent(tx, { case: id(c), message, agent }));
    return c.body(null, 204);
  });
  /** An agent said when it comes back: at once, or never. */
  co.post('/cases/:id/returns/:run', may('work'), async (c) => {
    const { when } = read(z.object({ when: z.enum(['now', 'never']) }), await json(c));
    await here(c, async (tx) => {
      await mayAct(c, tx, id(c));
      await work.goOn(tx, id(c), z.uuid().parse(c.req.param('run')), when);
    });
    return c.body(null, 204);
  });
  co.post('/cases/:id/leave', async (c) => {
    await here(c, (tx) => work.leaveTalk(tx, id(c), c.get('account').id));
    return c.body(null, 204);
  });
  co.post('/cases/:id/seen', async (c) => {
    await here(c, (tx) => work.seen(tx, id(c), c.get('account').id));
    return c.body(null, 204);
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
    await here(c, async (tx) => {
      await mayAct(c, tx, id(c));
      await work.setCase(tx, id(c), { ...(title ? { title } : {}), ...(state ? { state } : {}) });
    });
    return c.body(null, 204);
  });
  co.post('/cases/:id/replan', may('manage'), async (c) => {
    await here(c, (tx) => work.replan(tx, id(c)));
    return c.body(null, 204);
  });
  co.get('/requests', async (c) => {
    const mine = c.req.query('mine') ? { person: c.get('account').id } : {};
    const asked = await here(c, (tx) => work.requests(tx, { ...mine, state: 'open' }));
    return c.json(asked.filter((ask) => isFor(c, ask)));
  });
  /** That someone lacks an access is between them and who manages. */
  const isFor = (c: Asked, { kind, person }: Ask) =>
    kind !== 'access' || person === c.get('account').id || allowed(c, 'manage');
  const askedTo = async (c: Asked): Promise<Ask> => {
    const ask = await here(c, (tx) => work.request(tx, id(c)));
    if (!isFor(c, ask)) throw new KeteError('request_unknown', 404);
    return ask;
  };
  co.get('/requests/:id', async (c) => c.json(await askedTo(c)));
  co.post('/requests/:id', may('work'), async (c) => {
    const read = z
      .object({
        do: z.enum(['accept', 'refuse', 'reply', 'retry', 'skip', 'other']),
        other: z.string().max(40).optional(),
        piece: z.unknown().optional(),
        text: z.string().max(4000).optional(),
        values: z.record(z.string(), z.unknown()).optional(),
      })
      .safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_answer');
    const { text, values, other, piece, do: what } = read.data;
    const asked = await askedTo(c);
    // It was put to someone: they answer, or who manages the company.
    if (asked.person !== c.get('account').id && c.get('role') !== 'admin')
      throw new KeteError('not_yours', 403);
    if (asked.kind === 'access' && !allowed(c, 'manage')) throw new KeteError('not_allowed', 403);
    // What every agent will follow is for who manages the company.
    if (
      asked.kind === 'lesson' &&
      what === 'accept' &&
      (values?.for ?? asked.body.for) === 'everyone' &&
      c.get('role') !== 'admin'
    )
      throw new KeteError('not_allowed', 403);
    // A file given in the answer is one of the matter from then on: the agent may read it.
    const shown = asked.body.piece as Piece | undefined;
    const given =
      shown?.kind === 'form' && typeof piece === 'object' && piece
        ? filesOf({ ...shown, values: piece as Record<string, unknown> }).map((f) => f.id)
        : [];
    if (given.length) await here(c, (tx) => files.find(tx, z.array(z.uuid()).parse(given)));
    await beyond(c, async (tx) => {
      await work.answer(tx, asked.id, me(c), access(c), {
        do: what,
        ...(text ? { text } : {}),
        ...(values ? { values } : {}),
        ...(other ? { other } : {}),
        ...(piece !== undefined ? { piece } : {}),
      });
      if (asked.case) await files.attach(tx, given, [{ kind: 'case', id: asked.case }]);
      if (asked.kind !== 'access') return;
      const yes = what === 'accept';
      const { who, page } = asked.body;
      const level = values?.level ?? 'read';
      if (yes) await setRight(tx, { who: { kind: 'one', id: who }, page, level });
      afterCommit(tx, () => {
        if (yes) hub.tell(`company:${c.get('company')}`, 'rights');
        engine.told(() => engine.news.opened(c.get('company'), asked, yes));
      });
    });
    if (asked.kind === 'lesson') learned(c);
    return c.body(null, 204);
  });
}
