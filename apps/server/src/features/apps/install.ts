// Puts an application in a company: all of it, or nothing.
import { type Field, isDerived, type Model } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import type { Account } from '../accounts/index.ts';
import type { Engine } from '../../engine.ts';
import type { Page } from '@kete/views';
import { keepPaper } from '../papers/index.ts';
import { bringRights, closeTo } from './access.ts';
import { without } from './guests.ts';
import { ACTED, type AppFile, EVERYWHERE, INSTALLER, renamed } from './shape.ts';

/** Each model of the file that one already here replaces. */
export type Reused = Record<string, string>;
export type MadeKind = 'model' | 'skill' | 'agent' | 'team' | 'attribution' | 'view' | 'board';
export interface Made {
  kind: MadeKind;
  id: string;
}
/** What an installation would do, said before it is done. */
export interface Look {
  name: string;
  about: string;
  icon: string;
  holder: string | null;
  models: {
    id: string;
    name: string;
    fields: string[];
    reused: boolean;
    /** Of another application: never made here. */
    guest: boolean;
    fits: { id: string; name: string }[];
  }[];
  agents: { name: string; role: string; level: 'read' | 'propose' | 'write' }[];
  skills: string[];
  teams: string[];
  /** `paused`: it waits for someone to start it, since another already answers the same messages. */
  attributions: { name: string; holder: string | null; auto: boolean; paused: boolean }[];
  views: { name: string; model: string }[];
  boards: string[];
  pages: { id: string; name: string; aim: Page['aim']; model: string | null }[];
}

const live = (m: Model) => m.fields.filter((f) => !f.archived) as Field[];
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/** The name, or the name and a number when it is taken. */
export function free(name: string, taken: string[], most = 60, between = ' '): string {
  const used = new Set(taken.map(fold));
  for (let n = 1; ; n++) {
    const end = n === 1 ? '' : `${between}${n}`;
    const tried = `${name.slice(0, most - end.length).trimEnd()}${end}`;
    if (!used.has(fold(tried))) return tried;
  }
}
const allFree = (names: string[], taken: string[]) => {
  const used = [...taken];
  return names.map((name) => {
    const given = free(name, used);
    used.push(given);
    return given;
  });
};

/** Whether a model already here can stand for one of the file. Links are compared once all is chosen. */
function fits(
  wanted: Field[],
  here: Field[],
  modelOf: (id: string) => string | undefined,
): boolean {
  return wanted.every((f) => {
    const own = here.find((h) => h.key === f.key);
    if (!own || own.kind !== f.kind) return false;
    if (isDerived(f) !== isDerived(own)) return false;
    if (f.kind === 'lines' && own.kind === 'lines')
      return f.columns.every((c) => own.columns.some((o) => o.key === c.key && o.kind === c.kind));
    if (('multiple' in f && f.multiple) !== ('multiple' in own && own.multiple)) return false;
    if (f.kind === 'text' && own.kind === 'text') return f.long === own.long;
    if (f.kind === 'money' && own.kind === 'money') return f.currency === own.currency;
    if (f.kind === 'choice' && own.kind === 'choice')
      return f.options.every((o) => own.options.includes(o));
    if (f.kind === 'link' && own.kind === 'link') {
      const target = modelOf(f.model);
      return !target || target === own.model;
    }
    return true;
  });
}

/** One at a time in a company: the names chosen stay free until they are written. */
export const alone = (tx: Scoped) =>
  tx.query(`select pg_advisory_xact_lock(hashtextextended(kete_space()::text, 2))`);

async function plan(tx: Scoped, { base, work }: Engine, given: AppFile, reused: Reused) {
  const here = await base.models(tx, { level: 'manage' });
  const chosen = (id: string) => (Object.hasOwn(reused, id) ? reused[id] : undefined);
  const file = without(
    given,
    new Set(given.models.flatMap((m) => (m.guest && !chosen(m.id) ? [m.id] : []))),
  );
  for (const m of file.models) {
    const taken = chosen(m.id);
    if (!taken) continue;
    const own = here.find((h) => h.id === taken);
    // A link to a model that is only being made cannot already be there.
    const target = (id: string) => chosen(id) ?? 'new';
    if (!own || !fits(m.fields, live(own), target))
      throw new KeteError('model_unfit', 409, { name: m.name, model: own?.name ?? '' });
  }
  const agents = await work.agents(tx);
  const teams = await work.teams(tx);
  const attributions = await work.attributions(tx);
  const known = await work.skills(tx);
  const made = file.models.filter((m) => !chosen(m.id));
  const names = {
    models: allFree(
      made.map((m) => m.name),
      here.map((m) => m.name),
    ),
    skills: allFree(
      file.skills.map((s) => s.name),
      known.map((s) => s.name),
    ),
    agents: allFree(
      file.agents.map((a) => a.definition.name),
      agents.map((a) => a.definition.name),
    ),
    teams: allFree(
      file.teams.map((t) => t.definition.name),
      teams.map((t) => t.definition.name),
    ),
  };
  // A result keeps its own name: two applications would otherwise wake each other's agents.
  const facts = new Map<string, string>();
  for (const { definition } of file.attributions) {
    const { fact } = definition.result;
    const taken = [
      ...attributions.map((a) => a.definition.result.fact),
      ...file.attributions.map((a) => a.definition.result.fact).filter((f) => f !== fact),
      ...facts.values(),
      ...EVERYWHERE,
      ...ACTED,
    ];
    facts.set(fact, free(fact, taken, 40, '_'));
  }
  const answered = new Set(
    attributions.filter((a) => a.enabled).flatMap((a) => a.definition.wake.facts),
  );
  const next: AppFile = {
    ...file,
    models: made.map((m, i) => ({ ...m, name: names.models[i]! })),
    skills: file.skills.map((s, i) => ({ ...s, name: names.skills[i]! })),
    agents: file.agents.map((a, i) => ({
      ...a,
      definition: {
        ...a.definition,
        name: names.agents[i]!,
        thinks: {},
        rights: neverOnly(a.definition.rights),
      },
    })),
    teams: file.teams.map((t, i) => ({
      ...t,
      definition: { ...t.definition, name: names.teams[i]! },
    })),
    attributions: file.attributions.map(({ definition: d, enabled, team, role }) => ({
      ...(team && { team }),
      ...(role && { role }),
      enabled: enabled && !d.wake.facts.some((f) => EVERYWHERE.includes(f) && answered.has(f)),
      definition: {
        ...d,
        rights: neverOnly(d.rights),
        wake: {
          ...d.wake,
          facts: d.wake.facts.map((f) => facts.get(f) ?? f),
          when: d.wake.when.map((c) => ({ ...c, fact: facts.get(c.fact) ?? c.fact })),
        },
        result: { ...d.result, fact: facts.get(d.result.fact)! },
        ...(d.does && {
          does: {
            ...d.does,
            values: Object.fromEntries(
              Object.entries(d.does.values).map(([key, from]) => [
                key,
                'said' in from ? { ...from, fact: facts.get(from.fact) ?? from.fact } : from,
              ]),
            ),
          },
        }),
      },
    })),
  };
  return { here, next };

  /** What comes from elsewhere brings no permission: what is not refused is asked. */
  function neverOnly(rights: Record<string, 'alone' | 'ask' | 'never'>) {
    const known = new Set<string>(work.actions.map((a) => a.name));
    return Object.fromEntries(
      Object.entries(rights).filter(([name, right]) => right === 'never' && known.has(name)),
    );
  }
}

/** What a file holds, in words. */
export function told(file: AppFile, models: Look['models']): Look {
  return {
    name: file.name,
    about: file.about,
    models,
    agents: file.agents.map(({ definition: d }) => ({
      name: d.name,
      role: d.role,
      level: d.access.level,
    })),
    skills: file.skills.map((s) => s.name),
    teams: file.teams.map((t) => t.definition.name),
    attributions: file.attributions.map(({ definition: d, enabled }) => ({
      name: d.name,
      holder: file.agents.find((a) => a.id === d.holder.id)?.definition.name ?? null,
      auto: d.holder.kind === 'auto',
      paused: !enabled,
    })),
    views: file.views.map(({ view }) => ({
      name: view.name,
      model: models.find((m) => m.id === view.model)!.name,
    })),
    boards: file.boards.map((b) => b.name),
    icon: file.icon,
    holder: file.agents.find((a) => a.id === file.holder)?.definition.name ?? null,
    pages: file.pages.map(({ id, name, aim, model }) => ({
      id,
      name,
      aim,
      model: models.find((m) => m.id === model)?.name ?? null,
    })),
  };
}
export const asIs = (file: AppFile): Look =>
  told(
    file,
    file.models.map(({ id, name, fields }) => ({
      id,
      name,
      fields: fields.map((f) => f.label),
      reused: false,
      guest: !!file.models.find((m) => m.id === id)?.guest,
      fits: [],
    })),
  );

export async function look(
  tx: Scoped,
  engine: Engine,
  file: AppFile,
  reused: Reused,
): Promise<Look> {
  const { here, next } = await plan(tx, engine, file, reused);
  const nameOf = (id: string) =>
    here.find((m) => m.id === reused[id])?.name ??
    [...next.models, ...file.models].find((m) => m.id === id)!.name;
  return told(
    next,
    file.models.map((m) => ({
      id: m.id,
      name: nameOf(m.id),
      fields: m.fields.map((f) => f.label),
      reused: Object.hasOwn(reused, m.id),
      guest: !!m.guest,
      fits: here
        .filter((h) => fits(m.fields, live(h), () => undefined))
        .map(({ id, name }) => ({ id, name })),
    })),
  );
}

export async function install(
  tx: Scoped,
  engine: Engine,
  file: AppFile,
  {
    reused = {},
    by,
    open = true,
  }: {
    reused?: Reused;
    by: Pick<Account, 'id' | 'zone'>;
    /** Otherwise what it brings is seen by those who manage, and by its own agents and teams. */
    open?: boolean;
  },
): Promise<string> {
  const { base, work, views } = engine;
  await alone(tx);
  const { next } = await plan(tx, engine, file, reused);
  const ids = new Map<string, string>(
    file.models.flatMap((m) => (reused[m.id] ? [[m.id, reused[m.id]!] as const] : [])),
  );
  const made: Made[] = [];
  // Agents and views are named where they are written: the others choose their own now.
  const to = (kind: string, id: string) => {
    if (!ids.has(id)) ids.set(id, kind === 'model' ? randomUUID() : id);
    return ids.get(id)!;
  };
  const app = renamed(next, to);
  if (app.models.length)
    await base.write(
      tx,
      { level: 'manage' },
      {
        actor: { kind: 'person', id: by.id },
        via: 'app',
        reason: app.name,
        ops: app.models.map(({ guest: _, ...m }) => ({ kind: 'model.create' as const, ...m })),
      },
    );
  for (const m of app.models) made.push({ kind: 'model', id: m.id });
  // The documents of a table already here stay as they are.
  for (const { model, paper } of app.papers) {
    const m = app.models.find((x) => x.id === model);
    if (m) await keepPaper(tx, m, paper);
  }
  const someone = (s: { kind: 'agent' | 'person'; id: string }) =>
    s.kind === 'agent' ? { ...s, id: ids.get(s.id)! } : { ...s, id: by.id };
  for (const { id: named, ...s } of app.skills) {
    const { id } = await work.saveSkill(tx, s);
    ids.set(named, id);
    made.push({ kind: 'skill', id });
  }
  const known = (d: { skills: string[] }) => d.skills.map((s) => ids.get(s)!);
  for (const a of app.agents) {
    const { id } = await work.saveAgent(tx, {
      owner: by.id,
      definition: { ...a.definition, skills: known(a.definition) },
    });
    ids.set(a.id, id);
    made.push({ kind: 'agent', id });
  }
  for (const t of app.teams) {
    // Whoever installs it is of the team: they see what it does.
    const members = [...t.definition.members.map(someone), { kind: 'person' as const, id: by.id }];
    const place = (who: string | null) => who && (who === INSTALLER ? by.id : ids.get(who)!);
    const roles = t.definition.roles.map((r) => ({ ...r, who: place(r.who) }));
    const { id } = await work.saveTeam(tx, {
      definition: {
        ...t.definition,
        skills: known(t.definition),
        members,
        roles,
        lead: place(t.definition.lead),
      },
    });
    ids.set(t.id, id);
    made.push({ kind: 'team', id });
  }
  // Once they are all there: one may be above another that came before it.
  const placed = new Map((await work.teams(tx)).map((g) => [g.id, g]));
  for (const t of app.teams)
    if (t.parent) {
      const { id, definition } = placed.get(ids.get(t.id)!)!;
      await work.saveTeam(tx, { id, definition, parent: ids.get(t.parent)! });
    }
  for (const { definition: d, enabled, team, role } of app.attributions) {
    const { start } = d.wake;
    const { id } = await work.saveAttribution(tx, {
      enabled,
      team: team && ids.get(team),
      role,
      definition: {
        ...d,
        holder: d.holder.kind === 'auto' ? d.holder : someone(d.holder),
        // Whoever installs it answers for what is done by itself.
        ...(d.does && { does: { ...d.does, who: by.id } }),
        wake: { ...d.wake, ...(start?.on === 'time' && { start: { ...start, zone: by.zone } }) },
      },
    });
    made.push({ kind: 'attribution', id });
  }
  const who = { id: by.id, manage: true };
  for (const v of app.views) {
    const { id } = await views.save(tx, { level: 'manage' }, who, { view: v.view });
    ids.set(v.id, id);
    made.push({ kind: 'view', id });
  }
  for (const b of app.boards) {
    const { id } = await views.saveBoard(tx, who, {
      board: { name: b.name, tiles: b.tiles.map((t) => ({ ...t, view: ids.get(t.view)! })) },
      about: b.team ? `team:${ids.get(b.team)!}` : null,
    });
    ids.set(b.id!, id);
    made.push({ kind: 'board', id });
  }
  const models = app.models.map((m) => m.id);
  if (!open) {
    await closeTo(tx, models);
    const own = app.agents.flatMap(({ id }) =>
      models.map((model) => ({
        who: { kind: 'agent' as const, id },
        model,
        level: 'write' as const,
      })),
    );
    await bringRights(tx, own, { models, idOf: (id) => ids.get(id)! });
  }
  await bringRights(tx, app.rights, { models, idOf: (id) => ids.get(id)! });
  const pages: Page[] = app.pages.map(({ views, board, ...p }) => ({
    ...p,
    id: randomUUID(),
    views: views.map((v) => ids.get(v)!),
    ...(board && { board: ids.get(board)! }),
  }));
  const tasks = app.tasks.map((task) => ({
    ...task,
    id: randomUUID(),
    agent: task.agent && ids.get(task.agent)!,
  }));
  const { rows } = await tx.query<{ id: string }>(
    `insert into apps (space_id, name, about, icon, holder, made, pages, tasks, installed_by)
     values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [
      app.name,
      app.about,
      app.icon,
      app.holder ? ids.get(app.holder)! : null,
      JSON.stringify(made),
      JSON.stringify(pages),
      JSON.stringify(tasks),
      by.id,
    ],
  );
  return rows[0]!.id;
}
