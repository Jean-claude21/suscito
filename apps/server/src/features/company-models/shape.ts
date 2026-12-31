// The file of a company model: a few questions, and what each answer brings. Nothing here knows a trade.
import type { AppFile, AppFileInput } from '../apps/index.ts';
import { Icon, INSTALLER, Key, readApp } from '../apps/index.ts';
import { KeteError } from '@kete/core';
import { Count, GoalDefinition } from '@kete/goals';
import { AgentDefinition, read, SkillInput, TeamDefinition } from '@kete/work';
import { z } from 'zod';

const Id = z.uuid();
const Words = z.string().trim().min(1).max(300);
/** For which answers something is there: one of these, for each question it names. */
const When = z.record(Key, z.array(Key).min(1)).default({});
export type When = z.infer<typeof When>;
/** One of the tables of one of its applications. */
const Table = z.object({ app: Key, model: Id });

const goal = GoalDefinition.shape;
/** Where a first thing to do is done. Each is a page that exists once all is installed. */
export const To = z.discriminatedUnion('do', [
  /** Write a first record of one's own there. */
  Table.extend({ do: z.literal('record') }),
  /** How the document of this table looks. */
  Table.extend({ do: z.literal('paper') }),
  z.object({ do: z.literal('form'), app: Key }),
  z.object({ do: z.literal('steps'), app: Key }),
  z.object({ do: z.literal('access'), app: Key }),
  z.object({ do: z.literal('agent'), agent: Key }),
  /** What this agent follows, to make it one's own. */
  z.object({ do: z.literal('skill'), agent: Key, skill: Id }),
  z.object({ do: z.literal('mail') }),
  z.object({ do: z.literal('machine') }),
  z.object({ do: z.literal('goals') }),
]);
export type To = z.infer<typeof To>;

export const CompanyModel = z.object({
  /** The version of this format. */
  suscito_company: z.literal(1),
  name: z.string().trim().min(1).max(60),
  about: Words,
  icon: Icon,
  questions: z
    .array(
      z.object({
        key: Key,
        ask: Words,
        options: z
          .array(z.object({ key: Key, label: z.string().trim().min(1).max(60) }))
          .min(2)
          .max(5),
      }),
    )
    .min(1)
    .max(4),
  /**
   * What becomes of one request, in order. `{key}` stands for the name of an agent, `{me}` for whoever
   * reads it.
   */
  path: z
    .array(z.object({ what: Words, who: Words, when: When }))
    .min(2)
    .max(16),
  /** What its agents know how to do: each names those it follows. They come with whoever holds them. */
  skills: z
    .array(SkillInput.omit({ origin: true }).required({ id: true, about: true, text: true }))
    .max(24)
    .default([]),
  /** They belong to the company: its applications name them by their id. */
  agents: z
    .array(z.object({ key: Key, id: Id, definition: AgentDefinition, when: When }))
    .max(12)
    .default([]),
  teams: z
    .array(z.object({ key: Key, id: Id, definition: TeamDefinition, when: When }))
    .max(12)
    .default([]),
  /**
   * Two of the same key, for different answers, are two forms of one application. One leans only on
   * those before it.
   */
  apps: z
    .array(
      z.object({
        key: Key,
        file: z.unknown().transform((raw) => readApp(raw)),
        /** Where its guest tables are. */
        guests: z.record(Id, Table).default({}),
        when: When,
      }),
    )
    .min(1)
    .max(20),
  goals: z
    .array(
      z.object({
        key: Key,
        /** None: the whole company wants it. */
        team: Key.optional(),
        text: goal.text,
        kind: goal.kind,
        side: goal.side,
        target: goal.target,
        unit: goal.unit,
        /** So many days from the first. */
        days: z.number().int().min(7).max(730),
        count: z.object({ app: Key, of: Count }).optional(),
        when: When,
      }),
    )
    .max(12)
    .default([]),
  /**
   * An example, to see how it holds together. In its values, `{ sample }` is another record of it,
   * `{ day }` so many days from today, `{ me: true }` whoever installs it.
   */
  sample: z
    .array(Table.extend({ key: Key, values: z.record(z.string(), z.unknown()), when: When }))
    .max(40)
    .default([]),
  first: z
    .array(z.object({ key: Key, title: Words, say: Words, to: To, when: When }))
    .max(20)
    .default([]),
});
export type CompanyModel = z.infer<typeof CompanyModel>;
export type AppOf = CompanyModel['apps'][number];
export type CompanyModelInput = Omit<z.input<typeof CompanyModel>, 'apps'> & {
  apps: { key: string; file: AppFileInput; guests?: AppOf['guests']; when?: When }[];
};

export type Answers = Record<string, string>;
export const fits = (when: When, answers: Answers) =>
  Object.entries(when).every(([question, those]) => those.includes(answers[question]!));

/** Every way to answer. */
export const everyAnswer = ({ questions }: Pick<CompanyModel, 'questions'>): Answers[] =>
  questions.reduce<Answers[]>(
    (all, q) => all.flatMap((a) => q.options.map((o) => ({ ...a, [q.key]: o.key }))),
    [{}],
  );

/** The answers given, and the first of each question for the others. */
export function answered({ questions }: CompanyModel, given: Answers): Answers {
  const answers = Object.fromEntries(
    questions.map((q) => [q.key, given[q.key] ?? q.options[0]!.key]),
  );
  for (const [key, said] of Object.entries(given))
    if (!questions.find((q) => q.key === key)?.options.some((o) => o.key === said))
      throw new KeteError('bad_request', 400);
  return answers;
}

/** What these answers give. */
export const chosen = (m: CompanyModel, answers: Answers) => {
  const pick = <T extends { when: When }>(all: T[]) => all.filter((x) => fits(x.when, answers));
  return {
    path: pick(m.path),
    agents: pick(m.agents),
    teams: pick(m.teams),
    apps: pick(m.apps),
    goals: pick(m.goals),
    sample: pick(m.sample),
    first: pick(m.first),
  };
};

const broken = (what: string) => new KeteError('model_broken', 422, { what });

/** Reads a model. For any answer, what it names is there. */
export function readModel(raw: unknown): CompanyModel {
  const m = read(CompanyModel, raw);
  const questions = new Map(m.questions.map((q) => [q.key, q.options.map((o) => o.key)]));
  for (const { when } of [
    ...[...m.path, ...m.agents, ...m.teams, ...m.apps, ...m.goals, ...m.sample, ...m.first],
  ])
    for (const [q, those] of Object.entries(when))
      if (!those.every((o) => questions.get(q)?.includes(o))) throw broken('when');
  // `{me}`: whoever reads it.
  const agents = new Set(['me', ...m.agents.map((a) => a.key)]);
  for (const text of [...m.path.map((p) => p.who), ...m.first.flatMap((f) => [f.title, f.say])])
    for (const [, key] of text.matchAll(/\{([^}]+)\}/g))
      if (!agents.has(key!)) throw broken('name');
  // What acts outside is asked for: nobody has agreed to anything yet.
  if (m.agents.some((a) => Object.values(a.definition.rights).includes('alone')))
    throw broken('right');
  const taught = new Set(m.agents.flatMap((a) => a.definition.skills));
  if (taught.size !== m.skills.length || !m.skills.every((s) => taught.has(s.id)))
    throw broken('skill');
  for (const answers of everyAnswer(m)) whole(chosen(m, answers));
  return m;
}
function whole(c: ReturnType<typeof chosen>) {
  const files = new Map<string, AppFile>();
  const people = new Set([...c.agents, ...c.teams].map((x) => x.id));
  const own = (app: string, model: string) =>
    files.get(app)?.models.some((m) => m.id === model && !m.guest);
  for (const t of c.teams)
    for (const who of [
      t.definition.lead,
      ...t.definition.roles.map((r) => r.who),
      ...t.definition.members.map((x) => x.id),
    ])
      if (who && who !== INSTALLER && !people.has(who)) throw broken('team');
  for (const a of c.apps) {
    if (files.has(a.key)) throw broken('twice');
    for (const { app, model } of Object.values(a.guests))
      if (files.has(app) && !own(app, model)) throw broken('guest');
    for (const { id, guest } of a.file.models)
      if (!guest !== !Object.hasOwn(a.guests, id)) throw broken('guest');
    files.set(a.key, a.file);
  }
  for (const g of c.goals) {
    if (g.team && !c.teams.some((t) => t.key === g.team)) throw broken('goal');
    if (g.count && !own(g.count.app, g.count.of.model)) throw broken('goal');
  }
  for (const s of c.sample) if (!own(s.app, s.model)) throw broken('sample');
  for (const { to } of c.first) {
    if ('model' in to && !own(to.app, to.model)) throw broken('first');
    if ('app' in to && !files.has(to.app)) throw broken('first');
    if (!('agent' in to)) continue;
    const agent = c.agents.find((a) => a.key === to.agent);
    if (!agent || ('skill' in to && !agent.definition.skills.includes(to.skill)))
      throw broken('first');
  }
}
