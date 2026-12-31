// Brings a whole model to a company: all of it, or nothing.
import type { Values } from '@kete/base';
import type { Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import type { Engine } from '../../engine.ts';
import type { Account } from '../accounts/index.ts';
import { alone, bringPeople, free, install, teamWithout } from '../apps/index.ts';
import { ALL, dayOf } from '../goals/index.ts';
import { note } from '../history/index.ts';
import { brings, nothing, type Plan, planOf, Said, standing, type Tables } from './plan.ts';
import type { CompanyModel, To } from './shape.ts';
import { begin, type Going } from './starts.ts';

export async function installModel(
  tx: Scoped,
  engine: Engine,
  key: string,
  model: CompanyModel,
  said: Said,
  { by, sample }: { by: Pick<Account, 'id' | 'zone'>; sample: boolean },
): Promise<void> {
  const { base, work } = engine;
  await alone(tx);
  const p = await planOf(tx, engine, model, said);
  if (!brings(p)) throw nothing();
  const have = new Map(
    [...p.agents, ...p.teams].flatMap((x) => (x.had ? [[x.of.id, x.had.id] as const] : [])),
  );
  await bringThem(tx, engine, model, p, { by, have });

  // One after the other: each may lean on the tables of those before it.
  const at = new Map<string, { app: string; tables: Tables }>();
  const made: string[] = [];
  for (const a of p.apps) {
    if (a.had) at.set(a.of.key, { app: a.had.id, tables: a.had.tables });
    if (a.had || !a.on) continue;
    const guests = Object.entries(a.of.guests).flatMap(([id, g]) => {
      const there = at.get(g.app)?.tables[g.model];
      return there ? [[id, there] as const] : [];
    });
    const here = await base.models(tx, { level: 'manage' });
    const reused = standing(a.file, { ...a.uses, ...Object.fromEntries(guests) }, here);
    // Whoever begins sees it first, with its agents and its teams. They open it to whom they wish.
    const done = await install(tx, engine, a.file, { reused, have, by, open: false });
    at.set(a.of.key, { app: done.id, tables: done.models });
    made.push(a.of.key);
  }
  const today = await dayOf(tx, work, by.id);
  await bringGoals(tx, engine, p, { by: by.id, at, have, today });
  const example = sample ? await bringSample(tx, engine, p, { by: by.id, at, made, today }) : [];
  await begin(tx, {
    model: key,
    name: model.name,
    by: by.id,
    first: goings(p, at, have),
    sample: example,
  });
  await note(
    tx,
    { kind: 'person', id: by.id },
    { what: 'company_model', did: 'made', name: model.name },
  );
}

/** Its agents with what they know, and its teams, that all its applications share. */
async function bringThem(
  tx: Scoped,
  { work }: Engine,
  model: CompanyModel,
  p: Plan,
  { by, have }: { by: Pick<Account, 'id'>; have: Map<string, string> },
) {
  const fresh = <T extends Plan['agents'][number] | Plan['teams'][number]>(all: T[]) =>
    all.filter((x) => x.on && !x.had);
  const [agents, teams] = [fresh(p.agents), fresh(p.teams)];
  const there = new Set([...have.keys(), ...agents.map((a) => a.of.id)]);
  const absent = new Set(model.agents.map((a) => a.id).filter((id) => !there.has(id)));
  for (const { of, had } of p.skills) if (had) have.set(of.id, had.id);
  const taken = {
    agents: (await work.agents(tx)).map((a) => a.definition.name),
    teams: (await work.teams(tx)).map((t) => t.definition.name),
  };
  const named = (name: string, all: string[]) => {
    const own = free(name, all);
    all.push(own);
    return own;
  };
  await bringPeople(
    tx,
    work,
    {
      skills: p.skills.filter((s) => !s.had).map(({ of }) => ({ ...of, origin: null })),
      agents: agents.map(({ of, name }) => ({
        id: of.id,
        definition: { ...of.definition, name: named(name, taken.agents) },
      })),
      teams: teams.map(({ of, name }) => ({
        id: of.id,
        definition: {
          ...teamWithout(of.definition, absent),
          name: named(name, taken.teams),
        },
      })),
    },
    { by, ids: have },
  );
}

type At = Map<string, { app: string; tables: Tables }>;

async function bringGoals(
  tx: Scoped,
  { goals }: Engine,
  p: Plan,
  { by, at, have, today }: { by: string; at: At; have: Map<string, string>; today: string },
) {
  const company = (await tx.query<{ id: string }>('select kete_space() as id')).rows[0]!.id;
  const last = (days: number) =>
    new Date(Date.parse(`${today}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  for (const { of, had, on } of p.goals) {
    if (had || !on) continue;
    const team = have.get(p.teams.find((t) => t.of.key === of.team)?.of.id ?? '');
    const table = of.count && at.get(of.count.app)?.tables[of.count.of.model];
    // Without the table it counts, a person writes the figure.
    const count = table ? { ...of.count!.of, model: table } : null;
    const now = count
      ? (await goals.trial(tx, { level: 'manage' }, { count, start: today }, today)).value
      : 0;
    await goals.save(
      tx,
      {
        place: team ? { kind: 'team', id: team } : { kind: ALL, id: company },
        definition: {
          text: of.text,
          kind: of.kind,
          side: of.side,
          target: of.target,
          unit: of.unit,
          start: today,
          by: last(of.days),
          owner: by,
          from: now ?? 0,
          count,
        },
      },
      today,
    );
  }
}

/** Written like what is brought from elsewhere: it wakes nobody, and no step is taken for it. */
async function bringSample(
  tx: Scoped,
  { base }: Engine,
  p: Plan,
  { by, at, made, today }: { by: string; at: At; made: string[]; today: string },
): Promise<string[]> {
  const wanted = p.sample.filter((s) => made.includes(s.app));
  if (!wanted.length) return [];
  const ids = new Map(wanted.map((s) => [s.key, randomUUID()]));
  const day = (n: unknown) =>
    new Date(Date.parse(`${today}T12:00:00Z`) + Number(n) * 86_400_000).toISOString().slice(0, 10);
  const each = (values: object): object =>
    Object.fromEntries(Object.entries(values).map(([k, v]) => [k, said(v)]));
  const said = (value: unknown): unknown => {
    // Several of them, or lines, each with its own values.
    if (Array.isArray(value)) return value.map((v) => (v instanceof Object ? each(v) : v));
    if (!(value instanceof Object)) return value;
    if ('sample' in value) return ids.get(String(value.sample));
    return 'day' in value ? day(value.day) : by;
  };
  await base.write(
    tx,
    { level: 'manage' },
    {
      actor: { kind: 'person', id: by },
      via: 'import',
      ops: wanted.map((s) => ({
        kind: 'record.create' as const,
        id: ids.get(s.key)!,
        model: at.get(s.app)!.tables[s.model]!,
        values: each(s.values) as Values,
      })),
    },
  );
  return [...ids.values()];
}

/** Where each first thing leads, among what is there. */
function goings(p: Plan, at: At, have: Map<string, string>): Going[] {
  const names = new Map(p.agents.map((a) => [a.of.key, a.had?.definition.name ?? a.name]));
  const to = (x: To): Going['to'] | null => {
    if ('agent' in x) {
      const agent = have.get(p.agents.find((a) => a.of.key === x.agent)?.of.id ?? '');
      if (!agent || x.do === 'agent') return agent ? { do: x.do, agent } : null;
      // One that was here before keeps what it knows.
      const skill = have.get(p.skills.find((s) => s.of.id === x.skill)?.of.id ?? '');
      return skill ? { do: x.do, agent, skill } : null;
    }
    if (!('app' in x)) return x;
    const there = at.get(x.app);
    if (!there) return null;
    if (!('model' in x)) return { do: x.do, app: there.app };
    const model = there.tables[x.model];
    return model ? { do: x.do, app: there.app, model } : null;
  };
  return p.first.flatMap(({ key, title, say, to: where }) => {
    const there = to(where);
    const text = (s: string) => s.replace(/\{([^}]+)\}/g, (_, k: string) => names.get(k) ?? '');
    return there ? [{ key, title: text(title), say: text(say), to: there }] : [];
  });
}
