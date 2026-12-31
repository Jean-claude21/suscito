// What a model would bring to this company, as it is: what is here already is kept, and leaned on.
import type { Field, Model } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { type Goal, MOST } from '@kete/goals';
import type { Agent, ListedSkill, Team } from '@kete/work';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';
import {
  type AppFile,
  fits as canStand,
  fold,
  live,
  type Reused,
  withoutPeople,
} from '../apps/index.ts';
import { ALL } from '../goals/index.ts';
import { answered, type Answers, chosen, type CompanyModel } from './shape.ts';

type Kind = 'app' | 'agent' | 'team' | 'goal';
const Part = z.string().max(60);
/** What one said of it: the answers, what is left out, and how it is called here. */
export const Said = z.object({
  answers: z.record(Part, Part).default({}),
  /** `app:<key>`, `agent:<key>`, `team:<key>` or `goal:<key>`. */
  without: z.array(Part).max(80).default([]),
  names: z.record(Part, z.string().trim().min(1).max(60)).default({}),
});
export type Said = z.infer<typeof Said>;

type Of<K extends 'skills' | 'apps' | 'agents' | 'teams' | 'goals'> = CompanyModel[K][number];
interface Planned<T, H> {
  of: T;
  name: string;
  /** It is here already, and stays as it is. */
  had: H | undefined;
  on: boolean;
}
/** Its tables, as its file names them and as they are here. */
export type Tables = Record<string, string>;
interface HereApp {
  id: string;
  name: string;
  origin: { from: string; models: Tables } | null;
  made: { kind: string; id: string }[];
}
export interface Plan {
  answers: Answers;
  path: CompanyModel['path'];
  agents: Planned<Of<'agents'>, Agent>[];
  teams: Planned<Of<'teams'>, Team>[];
  /** What its new agents know: one of the same name here serves instead. */
  skills: { of: Of<'skills'>; had: ListedSkill | undefined }[];
  apps: (Planned<Of<'apps'>, { id: string; name: string; tables: Tables }> & {
    file: AppFile;
    /** Tables here that will serve, rather than new ones. */
    uses: Reused;
  })[];
  goals: (Omit<Planned<Of<'goals'>, Goal>, 'on'> & {
    on: boolean;
    /** As many as one may follow at once are there. */
    full: boolean;
  })[];
  sample: CompanyModel['sample'];
  first: CompanyModel['first'];
  here: Model[];
}

/** Which of the tables here stand for those: only what holds all they need. */
export function standing(file: AppFile, wanted: Reused, here: Model[]): Reused {
  let kept = Object.entries(wanted);
  for (let size = -1; size !== kept.length;) {
    size = kept.length;
    const now = new Map(kept);
    kept = kept.filter(([id, to]) => {
      const fields = file.models.find((m) => m.id === id)?.fields;
      const own = here.find((m) => m.id === to);
      return (
        !!fields && !!own && canStand(fields as Field[], live(own), (x) => now.get(x) ?? 'new')
      );
    });
  }
  return Object.fromEntries(kept);
}

/** Where the tables of an application are now. One made before this was kept is read by its names. */
function tablesOf(app: HereApp, file: AppFile, here: Model[]): Tables {
  const there = (id: string | undefined) => here.some((m) => m.id === id);
  if (app.origin)
    return Object.fromEntries(Object.entries(app.origin.models).filter(([, id]) => there(id)));
  const its = here.filter((m) => app.made.some((x) => x.kind === 'model' && x.id === m.id));
  const named = file.models.flatMap((m) => {
    const same = its.find((h) => fold(h.name) === fold(m.name));
    return same ? [[m.id, same.id] as const] : [];
  });
  return standing(file, Object.fromEntries(named), here);
}

export async function planOf(
  tx: Scoped,
  { base, work, goals }: Engine,
  model: CompanyModel,
  { answers: given, without, names }: Said,
): Promise<Plan> {
  const answers = answered(model, given);
  const c = chosen(model, answers);
  const here = await base.models(tx, { level: 'manage' });
  const [agentsHere, teamsHere, goalsHere] = [
    await work.agents(tx),
    await work.teams(tx),
    await goals.goals(tx),
  ];
  const { rows: appsHere } = await tx.query<HereApp>(
    'select id, name, origin, made from apps where gone_at is null order by created_at, id',
  );
  const on = (kind: Kind, key: string) => !without.includes(`${kind}:${key}`);
  const named = (kind: Kind, key: string, name: string) => names[`${kind}:${key}`] ?? name;
  const same = <T extends { definition: { name: string } }>(all: T[], name: string) =>
    all.find((x) => fold(x.definition.name) === fold(name));

  const agents = c.agents.map((of) => {
    const { name } = of.definition;
    return {
      of,
      name: named('agent', of.key, name),
      had: same(agentsHere, name),
      on: on('agent', of.key),
    };
  });
  const teams = c.teams.map((of) => {
    const { name } = of.definition;
    return {
      of,
      name: named('team', of.key, name),
      had: same(teamsHere, name),
      on: on('team', of.key),
    };
  });
  const learnt = new Set(
    agents.filter((a) => a.on && !a.had).flatMap((a) => a.of.definition.skills),
  );
  const known = await work.skills(tx);
  const skills = model.skills
    .filter((s) => learnt.has(s.id))
    .map((of) => ({ of, had: known.find((k) => fold(k.name) === fold(of.name)) }));
  const present = new Set([...agents, ...teams].filter((x) => x.had || x.on).map((x) => x.of.id));
  const absent = new Set(
    [...model.agents, ...model.teams].map((x) => x.id).filter((id) => !present.has(id)),
  );
  const apps = c.apps.map((of): Plan['apps'][number] => {
    const found =
      appsHere.find((a) => a.origin?.from === of.file.from) ??
      appsHere.find((a) => !a.origin && fold(a.name) === fold(of.file.name));
    const tables = found && tablesOf(found, of.file, here);
    // A table of the same name that holds all it needs serves as it is.
    const alike = of.file.models.flatMap((m) => {
      const own = !m.guest && here.find((h) => fold(h.name) === fold(m.name));
      return own ? [[m.id, own.id] as const] : [];
    });
    const name = named('app', of.key, of.file.name);
    return {
      of,
      name,
      had: found && { id: found.id, name: found.name, tables: tables! },
      on: on('app', of.key),
      file: withoutPeople({ ...of.file, name }, absent),
      uses: found ? {} : standing(of.file, Object.fromEntries(alike), here),
    };
  });
  const room = new Map<string, number>();
  const plannedGoals = c.goals.map((of) => {
    const team = teams.find((t) => t.of.key === of.team && (t.had || t.on));
    const place = team?.had?.id ?? team?.of.id ?? ALL;
    const taken = goalsHere.filter(
      (g) => !g.paused && (place === ALL ? g.place.kind === ALL : g.place.id === place),
    ).length;
    const had = goalsHere.find((g) => fold(g.definition.text) === fold(of.text));
    const wanted = !had && on('goal', of.key);
    const before = room.get(place) ?? 0;
    const full = !had && taken + before >= MOST;
    if (wanted && !full) room.set(place, before + 1);
    return { of, name: of.text, had, on: on('goal', of.key) && !full, full };
  });
  return { ...c, answers, skills, agents, teams, apps, goals: plannedGoals, here };
}

/** Whether there is anything to bring. */
export const brings = (p: Plan) =>
  [...p.apps, ...p.agents, ...p.teams, ...p.goals].some((x) => x.on && !x.had);

/** What would be there, in words, before anything is. */
export function told(model: CompanyModel, p: Plan) {
  const called = new Map(
    p.agents.map((a) => [a.of.key, a.had ? a.had.definition.name : a.on ? a.name : null]),
  );
  /** `null`: the person who reads it does it. */
  const who = (text: string) => {
    const [, key] = /^\{([^}]+)\}$/.exec(text) ?? [];
    if (key) return called.get(key) ?? null;
    let nobody = false;
    const said = text.replace(/\{([^}]+)\}/g, (_, k: string) => {
      const name = called.get(k);
      if (!name) nobody = true;
      return name ?? '';
    });
    return nobody ? null : said;
  };
  const named = (id: string | null) => {
    const agent = p.agents.find((a) => a.of.id === id);
    return agent ? (called.get(agent.of.key) ?? null) : null;
  };
  const kept = <T extends { had: unknown }>(x: T) => !!x.had;
  return {
    name: model.name,
    about: model.about,
    icon: model.icon,
    questions: model.questions.map((q) => ({ ...q, said: p.answers[q.key]! })),
    path: p.path.map(({ what, who: by }) => ({ what, who: who(by) })),
    apps: p.apps.map((a) => ({
      key: a.of.key,
      name: a.had?.name ?? a.name,
      about: a.of.file.about,
      icon: a.of.file.icon,
      kept: kept(a),
      on: a.on,
      /** Its pages, by name. */
      pages: a.of.file.pages.map((x) => x.name),
      uses: Object.values(a.uses).map((id) => p.here.find((m) => m.id === id)!.name),
    })),
    agents: p.agents.map((a) => {
      const { role, access, rights } = a.had?.definition ?? a.of.definition;
      return {
        key: a.of.key,
        name: a.had?.definition.name ?? a.name,
        role,
        level: access.level,
        send: rights['send_message'] ?? 'ask',
        /** What it would know how to do, to be read before. */
        skills: a.had
          ? []
          : model.skills
              .filter((s) => a.of.definition.skills.includes(s.id))
              .map(({ id, name, about, text }) => ({
                name,
                about,
                text,
                kept: p.skills.some((s) => s.of.id === id && !!s.had),
              })),
        kept: kept(a),
        on: a.on,
      };
    }),
    teams: p.teams.map((t) => ({
      key: t.of.key,
      name: t.name,
      purpose: t.of.definition.purpose,
      roles: t.of.definition.roles.map((r) => ({ name: r.name, who: named(r.who) })),
      kept: kept(t),
      on: t.on,
    })),
    goals: p.goals.map((g) => ({
      key: g.of.key,
      text: g.of.text,
      target: g.of.target,
      unit: g.of.unit,
      days: g.of.days,
      kept: kept(g),
      full: g.full,
      on: g.on,
    })),
    sample: p.sample.filter((s) => p.apps.some((a) => a.of.key === s.app && a.on && !a.had)).length,
    brings: brings(p),
  };
}
export type CompanyLook = ReturnType<typeof told>;

export const nothing = () => new KeteError('nothing_to_add', 409);
