import { afterCommit, inSpace, KeteError, type Scoped } from '@kete/core';
import { filesOf, type Piece } from '@kete/pieces';
import { type Ask, ProjectDefinition, read, TeamDefinition, within } from '@kete/work';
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

import { nameOf, note } from '../history/index.ts';
import { forgetRights, setRight } from '../rights/index.ts';
import { mayShapeSkill } from '../skills/index.ts';
import { decidedTrust } from '../trust/index.ts';

/** Agents and attributions, cases and talks, and what is asked to people. */
export function workRoutes(co: App, { db, engine, companies, hub }: Services) {
  const { files, goals, work } = engine;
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
        capped: await work.capped(tx),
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
  co.get('/recent', async (c) =>
    c.json(await here(c, async (tx) => within(tx, access(c), await work.recent(tx)))),
  );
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
    await companies.present(c.get('company'), definition.members);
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
      await goals.clear(tx, { kind: 'team', id: id(c) });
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
    await companies.present(c.get('company'), input.definition.members);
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
    await here(c, async (tx) => {
      await work.removeProject(tx, id(c));
      await goals.clear(tx, { kind: 'project', id: id(c) });
    });
    changed(c);
    return c.body(null, 204);
  });
  co.post('/attributions', may('manage'), async (c) => {
    const input = (await json(c)) as Parameters<typeof work.saveAttribution>[1];
    const { holder, does } = input.definition ?? {};
    const person = holder?.kind === 'person' ? holder.id : does?.who;
    if (person !== undefined) {
      const role = await companies.role(c.get('company'), String(person)).catch(() => null);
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
      ...(c.req.query('kept') ? { kept: true, limit: 200 } : {}),
    };
    return c.json(await here(c, (tx) => work.cases(tx, filter)));
  });
  co.get('/cases/:id', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const { from } = read(z.object({ from: z.uuid().optional() }), c.req.query());
        const story = await work.story(tx, id(c), { from });
        return {
          ...story,
          facts: await within(tx, access(c), story.facts),
          files: await files.on(tx, [
            { kind: 'case', id: story.case.id },
            ...story.messages.map((m) => ({ kind: 'message', id: m.id })),
            ...story.runs.map((r) => ({ kind: 'run', id: r.id })),
          ]),
        };
      }),
    ),
  );
  /** An agent said when it comes back: at once, or never. */
  co.post('/cases/:id/returns/:run', may('work'), async (c) => {
    const { when } = read(z.object({ when: z.enum(['now', 'never']) }), await json(c));
    await here(c, async (tx) => {
      await mayAct(c, tx, id(c));
      await work.goOn(tx, id(c), z.uuid().parse(c.req.param('run')), when);
    });
    return c.body(null, 204);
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
      if (!allowed(c, 'manage') && !(await work.tends(tx, id(c), c.get('account').id)))
        throw new KeteError('not_allowed', 403);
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
    // One more skill for an agent: like all it knows, given by who manages.
    const first = asked.kind === 'skill' && !!asked.body.first;
    const goesAlone = asked.kind === 'trust' && what === 'accept';
    if (
      (asked.kind === 'access' || goesAlone || (first && what === 'accept')) &&
      !allowed(c, 'manage')
    )
      throw new KeteError('not_allowed', 403);
    // What every agent will follow is for who manages the company.
    if (
      asked.kind === 'lesson' &&
      what === 'accept' &&
      (values?.for ?? asked.body.for) === 'everyone' &&
      c.get('role') !== 'admin'
    )
      throw new KeteError('not_allowed', 403);
    const skill = asked.kind === 'skill' && !first ? String(asked.body.skill) : null;
    if (skill && what === 'accept') await here(c, (tx) => mayShapeSkill(c, tx, work, skill));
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
      if (asked.kind === 'skill' && what === 'accept') {
        const on = skill ?? (await work.skillChange(tx, String(asked.body.change))).skill!;
        const name = (await nameOf(tx, 'skill', on))?.name;
        const did = first ? 'made' : 'changed';
        await note(tx, me(c), { what: 'skill', did, on, ...(name && { name }) });
        afterCommit(tx, () => {
          if (first) changed(c);
          for (const moved of ['skills', 'history']) hub.tell(`company:${c.get('company')}`, moved);
        });
      }
      if (goesAlone) {
        await decidedTrust(tx, me(c), String(asked.body.attribution));
        afterCommit(tx, () => changed(c));
      }
      if (asked.kind !== 'access') return;
      const yes = what === 'accept';
      const { who, page } = asked.body;
      const level = values?.level ?? 'read';
      if (yes) {
        await setRight(tx, { who: { kind: 'one', id: who }, page, level });
        const detail = {
          to: await nameOf(tx, 'person', who),
          page: page === 'cases' ? page : await nameOf(tx, 'model', page),
          level,
        };
        await note(tx, me(c), { what: 'right', did: 'set', detail });
      }
      afterCommit(tx, () => {
        if (yes) hub.tell(`company:${c.get('company')}`, 'rights');
        engine.told(() => engine.news.opened(c.get('company'), asked, yes));
      });
    });
    if (asked.kind === 'lesson') learned(c);
    return c.body(null, 204);
  });
}
