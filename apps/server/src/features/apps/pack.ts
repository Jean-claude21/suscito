// Makes the file of an application from what a company has: only how it works, nothing of what it holds.
import { type Field, gathersFrom, linksIn, type Model } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Page } from '@kete/views';
import type { Attribution, HeldAttribution, Skill } from '@kete/work';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';
import { papers } from '../papers/index.ts';
import { without } from './guests.ts';
import type { Made } from './install.ts';
import { rightsOf } from './access.ts';
import { type AppRow, holdApp } from './pages.ts';
import {
  type AppFile,
  ACTED,
  EVERYWHERE,
  INSTALLER,
  isPersonal,
  readApp,
  renamed,
  travelling,
} from './shape.ts';

const Ids = z.array(z.uuid()).max(100).default([]);
export const Picked = z.object({
  name: z.string().trim().min(1).max(60),
  about: z.string().trim().max(1000).default(''),
  models: Ids,
  agents: Ids,
  teams: Ids,
  boards: Ids,
  /** The application it is made from: its pages, its icon and who holds it go with it. */
  app: z.uuid().optional(),
});
export type Picked = z.infer<typeof Picked>;

const none = { icon: 'box', holder: null, pages: [], tasks: [] };

const live = (m: Model) => m.fields.filter((f) => !f.archived) as Field[];
/** The tables this one cannot do without. */
const beside = (fields: Field[]) => [
  ...linksIn(fields).map((l) => l.model),
  ...gathersFrom(fields),
];
const modelsOf = ({ definition: { wake, result, does } }: HeldAttribution) => [
  ...(does?.kind === 'make' ? [does.model] : []),
  ...(wake.start?.on === 'record' ? [wake.start.model] : []),
  ...result.fields.flatMap((f) => (f.kind === 'link' ? [f.model] : [])),
];

/**
 * Whether what a person or nobody does begins in what is taken, and ends there. Between this
 * application and another, one of the two ends is enough.
 */
function follows(
  { wake, does }: Attribution,
  { models, facts, others }: Record<'models' | 'facts' | 'others', Set<string>>,
): boolean {
  const { start } = wake;
  const makes = does?.kind === 'make' ? does.model : undefined;
  const taken = (id: string) => models.has(id) && !others.has(id);
  if (makes && start?.on === 'record' && (taken(makes) || taken(start.model)))
    return [makes, start.model].every((id) => models.has(id) || others.has(id));
  if (makes && !models.has(makes)) return false;
  if (start) return start.on === 'record' && models.has(start.model);
  const own = wake.facts.filter((f) => !ACTED.includes(f));
  return own.length > 0 && own.every((f) => facts.has(f));
}

/** What the other applications of the company made. */
async function madeByOthers(tx: Scoped, app: string): Promise<Set<string>> {
  const { rows } = await tx.query<{ id: string; made: Made[] }>(
    'select id, made from apps where gone_at is null',
  );
  const own = new Set(rows.find((r) => r.id === app)?.made.map((m) => m.id));
  return new Set(
    rows.flatMap((r) => (r.id === app ? [] : r.made.map((m) => m.id))).filter((id) => !own.has(id)),
  );
}

const isNamed = (v: unknown) => z.uuid().safeParse(v).success;
/** What a step does, without what names something or someone of the company it comes from. */
function travels(does: NonNullable<Attribution['does']>) {
  const all = Object.entries(does.values);
  const kept = all.filter(([, from]) => !('value' in from && [from.value].flat().some(isNamed)));
  // Without one of its values, someone completes it first.
  const agree = does.agree || kept.length < all.length;
  return { ...does, agree, who: INSTALLER, values: Object.fromEntries(kept) };
}

export async function pack(
  tx: Scoped,
  { base, work, views }: Engine,
  picked: Picked,
): Promise<AppFile> {
  const all = { level: 'manage' } as const;
  const known = {
    models: new Map((await base.models(tx, all)).map((m) => [m.id, m])),
    agents: new Map((await work.agents(tx)).map((a) => [a.id, a])),
    teams: new Map((await work.teams(tx)).map((t) => [t.id, t])),
    // What one keeps for oneself stays theirs.
    views: (await views.list(tx, all)).filter((v) => !v.private && !v.lost),
    boards: (await views.boards(tx)).filter((b) => !b.private),
    attributions: await work.attributions(tx),
    skills: [] as Skill[],
  };
  for (const kind of ['models', 'agents', 'teams'] as const)
    if (picked[kind].some((id) => !known[kind].has(id))) throw new KeteError('not_found', 404);
  const from: Pick<AppRow, 'icon' | 'holder' | 'pages' | 'tasks'> = picked.app
    ? await holdApp(tx, picked.app)
    : none;
  // Only what is still there, and is everyone's.
  const paged = from.pages.filter((p) =>
    p.model ? known.models.has(p.model) : known.boards.some((b) => b.id === p.board),
  );
  const wanted = new Set([...picked.boards, ...paged.flatMap((p) => p.board ?? [])]);
  const boards = known.boards.filter((b) => wanted.has(b.id));
  if (boards.length !== wanted.size) throw new KeteError('not_found', 404);

  // What another application brought stays its own: this one only leans on it.
  const others = picked.app ? await madeByOthers(tx, picked.app) : new Set<string>();
  // What was picked, then what it cannot work without, until nothing more is needed.
  const agents = new Set(picked.agents);
  if (from.holder && known.agents.has(from.holder)) agents.add(from.holder);
  for (const { agent } of from.tasks) if (agent && known.agents.has(agent)) agents.add(agent);
  const teams = new Set(picked.teams);
  const models = new Set([...picked.models, ...paged.flatMap((p) => p.model ?? [])]);
  const held = new Set<HeldAttribution>();
  for (const b of boards) {
    const team = b.about?.replace(/^team:/, '');
    if (team && known.teams.has(team)) teams.add(team);
    for (const t of b.tiles) {
      const view = known.views.find((v) => v.id === t.view);
      if (view) models.add(view.view.model);
    }
  }
  for (const id of teams)
    for (const m of known.teams.get(id)!.definition.members)
      if (m.kind === 'agent' && known.agents.has(m.id)) agents.add(m.id);
  for (let size = -1; size !== held.size;) {
    size = held.size;
    const awaited = new Set([...held].flatMap((a) => a.definition.wake.facts));
    const given = new Set([...held].map((a) => a.definition.result.fact));
    for (const a of known.attributions) {
      if (others.has(a.id)) continue;
      const { holder, result } = a.definition;
      const comes =
        holder.kind === 'agent'
          ? agents.has(holder.id)
          : follows(a.definition, { models, facts: given, others });
      if (!awaited.has(result.fact) && !comes) continue;
      held.add(a);
      if (holder.kind === 'agent') agents.add(holder.id);
    }
  }
  for (const a of held) modelsOf(a).forEach((id) => known.models.has(id) && models.add(id));
  const guests = new Set<string>();
  for (const id of models) {
    if (others.has(id) && !picked.models.includes(id)) {
      guests.add(id);
      continue;
    }
    for (const model of beside(live(known.models.get(id)!)))
      if (known.models.has(model)) models.add(model);
  }
  if (!agents.size && !models.size) throw new KeteError('app_empty', 400);

  const taken = new Set(
    [
      ...[...agents].map((id) => known.agents.get(id)!),
      ...[...teams].map((id) => known.teams.get(id)!),
    ].flatMap((h) => h.definition.skills),
  );
  for (const { id } of await work.skills(tx))
    if (taken.has(id)) known.skills.push(await work.skill(tx, id));
  const fieldsOf = (model: string) =>
    known.models.has(model) ? live(known.models.get(model)!) : [];
  const facts = new Set([
    ...EVERYWHERE,
    ...ACTED,
    ...[...held].map((a) => a.definition.result.fact),
  ]);
  const own = (model: string) => models.has(model) && !guests.has(model);
  const shown = known.views.filter((v) => own(v.view.model));
  // Nothing in it leads back to the company it comes from.
  const names = new Map<string, string>();
  const other = (_: string, id: string) => names.get(id) ?? names.set(id, randomUUID()).get(id)!;
  const file: AppFile = {
    suscito: 1,
    name: picked.name,
    about: picked.about,
    icon: from.icon,
    ...(from.holder && agents.has(from.holder) && { holder: from.holder }),
    pages: paged.map((p): Page => ({
      ...p,
      views: p.views.filter((v) => shown.some((s) => s.id === v)),
      ...(p.quick && {
        quick: p.quick.filter((q) => !q.where.some((c) => isPersonal(c, fieldsOf(p.model!)))),
      }),
    })),
    // Asked of an agent that does not come: whoever keeps the application there answers.
    tasks: from.tasks
      .filter((task) => own(task.model))
      .map((task) => ({ ...task, agent: agents.has(task.agent ?? '') ? task.agent : null })),
    papers: Object.entries(await papers(tx)).flatMap(([model, paper]) =>
      own(model) ? [{ model, paper }] : [],
    ),
    rights: (await rightsOf(tx, { models, teams, agents })).filter((r) => own(r.model)),
    models: [...models].map((id) => {
      const m = known.models.get(id)!;
      const fields = live(m);
      // A rule that names someone or something of here means nothing elsewhere.
      const rules = m.rules.filter(
        (r) => ![...r.when, ...r.hold].some((c) => isPersonal(c, fields)),
      );
      const { name, description, freeze } = m;
      return {
        id,
        name,
        description,
        fields: fields.map((f) => travelling(f, fields, fieldsOf)),
        ...(guests.has(id)
          ? { guest: true }
          : { ...(rules.length && { rules }), ...(freeze && { freeze }) }),
      };
    }),
    skills: known.skills
      .filter((s) => taken.has(s.id))
      .map(({ id, name, about, text, origin }) => ({ id, name, about, text, origin })),
    agents: [...agents].map((id) => {
      // Where it thinks is a machine of this company; what it may do is decided where it arrives.
      const { access, ...d } = known.agents.get(id)!.definition;
      const seen = Object.entries(access.models ?? {}).filter(([m]) => models.has(m));
      return {
        id,
        definition: {
          ...d,
          thinks: {},
          access: {
            level: access.level,
            ...(seen.length && { models: Object.fromEntries(seen) }),
          },
        },
      };
    }),
    teams: [...teams].map((id) => {
      const d = known.teams.get(id)!.definition;
      const members = d.members.filter((m) => m.kind === 'agent' && agents.has(m.id));
      const isPerson = (who: string) => d.members.some((m) => m.kind === 'person' && m.id === who);
      // Who installs it takes the place of the people.
      const travel = (who: string | null) =>
        !who ? null : isPerson(who) ? INSTALLER : agents.has(who) ? who : null;
      const above = known.teams.get(id)!.parent;
      return {
        id,
        ...(above && teams.has(above) && { parent: above }),
        definition: {
          ...d,
          members,
          lead: travel(d.lead),
          roles: d.roles.map((r) => ({ ...r, id: other('role', r.id), who: travel(r.who) })),
        },
      };
    }),
    attributions: [...held].flatMap(({ definition: d, enabled, team, role }) => {
      const { start } = d.wake;
      const where = start?.on === 'record' ? start.where : [];
      const kept = where.filter(
        (c) => !isPersonal(c, fieldsOf((start as { model: string }).model)),
      );
      const awaited = d.wake.facts.filter((f) => facts.has(f));
      // What woke it is gone from here too: it would never start.
      if (!awaited.length && !start) return [];
      return [
        {
          // Without one of its conditions it would start too often: someone completes it first.
          enabled: enabled && kept.length === where.length,
          ...(team && teams.has(team) && { team, ...(role && { role: other('role', role) }) }),
          definition: {
            ...d,
            holder: d.holder.kind === 'person' ? { ...d.holder, id: INSTALLER } : d.holder,
            wake: {
              ...d.wake,
              facts: awaited,
              when: d.wake.when.filter((c) => awaited.includes(c.fact)),
              ...(start?.on === 'record' && { start: { ...start, where: kept } }),
            },
            ...(d.does && { does: travels(d.does) }),
          },
        },
      ];
    }),
    views: shown.map(({ id, view }) => ({
      id,
      view: { ...view, where: view.where.filter((c) => !isPersonal(c, fieldsOf(view.model))) },
    })),
    boards: boards.map((b) => {
      const team = b.about?.replace(/^team:/, '');
      return {
        id: b.id,
        name: b.name,
        ...(team && teams.has(team) && { team }),
        tiles: b.tiles.filter((t) => shown.some((v) => v.id === t.view)),
      };
    }),
  };
  // A guest leads to more of its own application: that is not spoken of.
  const further = new Set(
    [...guests].flatMap((id) => beside(fieldsOf(id)).filter((m) => !models.has(m))),
  );
  const sent = renamed(without(file, further), other);
  return readApp({
    ...sent,
    tasks: sent.tasks.map((task) => ({ ...task, id: other('task', task.id) })),
    pages: sent.pages.map((p) => ({
      ...p,
      id: other('page', p.id),
      ...(p.quick && { quick: p.quick.map((q) => ({ ...q, id: other('quick', q.id) })) }),
    })),
  });
}
