// What the ready models are written with: small applications in a few lines, and the ready ones recast
// for the agents of a company.
import type { Condition, Field, FieldInput } from '@kete/base';
import {
  type AppFile,
  type AppFileInput,
  build,
  type Built,
  INSTALLER,
  part,
  readApp,
  ready,
  renamed,
} from '../../apps/index.ts';
import type { CompanyModelInput } from '../shape.ts';

export type Locale = 'fr' | 'en';
export const { date, long, step, title, who, salesTable, makingTable } = ready;

/** The same thing in both languages, side by side. */
export const inWords =
  (locale: Locale) =>
  <T>(fr: T, en: T): T =>
    locale === 'fr' ? fr : en;

type People = Pick<CompanyModelInput, 'agents' | 'teams'>;
/** In the file of an application, by name only: what they know comes with the company. */
const plain = (agents: People['agents'] = []) =>
  agents.map(({ id, definition }) => ({ id, definition: { ...definition, skills: [] } }));
type Step = AppFile['attributions'][number];
type StepInput = NonNullable<AppFileInput['attributions']>[number];
type Definition = StepInput['definition'];
type Wake = Definition['wake'];
export const [AGENT, TEAM] = [(n: number) => part(900 + n), (n: number) => part(950 + n)];
export const SKILL = (n: number) => part(980 + n);
/** Its own tables are 1, 2, 3; those of others, from 21. */
export const [own, guest] = [(n: number) => part(n), (n: number) => part(20 + n)];

export const is = (field: string, value: string): Condition => ({ field, is: 'equal', value });
/** A record comes to be so. */
export const comes = (model: string, value: string, ...more: Condition[]): Wake => ({
  start: { on: 'record', model, field: 'step', where: [is('step', value), ...more] },
});
/** Nobody holds it. */
export const auto = (name: string, fact: string, wake: Wake, does: object): StepInput => ({
  definition: {
    name,
    holder: { kind: 'auto' },
    wake,
    does: { ...does, who: INSTALLER } as Definition['does'],
    result: { fact, title: name },
  },
});
/** An agent holds it. `gives`: what it says once done, then what it leads to. */
export const by = (
  agent: string,
  s: {
    name: string;
    purpose: string;
    wake: Wake;
    fact: string;
    gives: string;
    also?: FieldInput[];
    team?: string;
    /** A person reads it before what follows: that is where it is corrected. */
    review?: true;
  },
): StepInput => ({
  ...(s.team && { team: s.team }),
  definition: {
    name: s.name,
    purpose: s.purpose,
    holder: { kind: 'agent', id: agent },
    wake: s.wake,
    result: {
      fact: s.fact,
      title: s.name,
      fields: [
        { kind: 'text', key: 'summary', label: s.gives, long: true, required: true },
        ...(s.also ?? []),
      ],
      ...(s.review && { review: true }),
    },
  },
});

export const link = (key: string, label: string, model: string, more: object = {}): FieldInput => ({
  kind: 'link',
  key,
  label,
  model,
  ...more,
});
export const text = (key: string, label: string, more: object = {}): FieldInput => ({
  kind: 'text',
  key,
  label,
  ...more,
});
export const number = (key: string, label: string, more: object = {}): FieldInput => ({
  kind: 'number',
  key,
  label,
  ...more,
});

type Level = 'read' | 'write';
/** For each team, what it may do: with all the tables of the application, or with these. */
export type Opened = Record<string, Level | Record<string, Level>>;
const rightsOf = (models: { id: string; guest?: boolean | undefined }[], opened: Opened) =>
  Object.entries(opened).flatMap(([team, may]) =>
    models.flatMap(({ id, guest }) => {
      const level = typeof may === 'string' ? may : may[id];
      return guest || !level
        ? []
        : [{ who: { kind: 'team' as const, id: team }, model: id, level }];
    }),
  );

/** The agents and the teams of the company, in the file of one of its applications. */
export const forPeople = (file: AppFile, { agents = [], teams = [] }: People, opened: Opened) =>
  readApp({
    ...file,
    agents: plain(agents),
    teams: teams.map(({ id, definition }) => ({ id, definition })),
    rights: rightsOf(file.models, opened),
  });

export interface Light extends Pick<Built, 'name' | 'about' | 'icon' | 'pages'> {
  /** The agent one asks about it. */
  holder: string;
  tables: { name: string; about: string; fields: FieldInput[] }[];
  /** Tables of the other applications: what is read of them. */
  guests?: { id: string; name: string; fields: FieldInput[] }[];
  steps?: StepInput[];
  asks: [name: string, say: string, table: number, wait?: true][];
}
/** An application told in a few lines, for people who are there already. */
export const light = (a: Light, people: People, opened: Opened, locale: Locale): AppFile => {
  const { tables, guests = [], steps = [], asks, ...app } = a;
  const file = build(
    {
      ...app,
      models: [
        ...tables.map(({ about, ...t }, n) => ({ ...t, id: own(n + 1), description: about })),
        ...guests.map((g) => ({ ...g, guest: true })),
      ],
      agents: plain(people.agents),
      teams: (people.teams ?? []).map(({ id, definition }) => ({ id, definition })),
      attributions: steps,
      tasks: tasks(asks),
    },
    locale,
  );
  return forPeople(readApp(file), people, opened);
};
export const tasks = (asks: Light['asks']) =>
  asks.map(([name, say, n, wait = false], i) => ({
    id: part(200 + i),
    model: own(n + 1),
    name,
    say,
    wait,
    agent: null,
  }));

/** A ready application whose agent is one of the company. It is still that application: found by `from`. */
export function recast(from: 'sales' | 'making', locale: Locale, agent: string): AppFile {
  const read = readApp({ ...ready[from](locale), from });
  const was = new Set(read.agents.map((a) => a.id));
  const next = renamed(read, (_, id) => (was.has(id) ? agent : id));
  return { ...next, agents: next.agents.slice(0, 1) };
}
/** The same with one of its steps held by another agent. */
export const heldBy = (file: AppFile, fact: string, agent: string): AppFile => ({
  ...file,
  attributions: file.attributions.map((a): Step =>
    a.definition.result.fact === fact
      ? { ...a, definition: { ...a.definition, holder: { kind: 'agent', id: agent } } }
      : a,
  ),
});
export const withSteps = (file: AppFile, steps: StepInput[]): AppFile => ({
  ...file,
  attributions: [...file.attributions, ...(steps as Step[])],
});
/** The same with one of its fields otherwise. */
export const withField = (
  file: AppFile,
  model: string,
  key: string,
  to: (f: Field) => FieldInput,
): AppFile => ({
  ...file,
  models: file.models.map((m) =>
    m.id === model
      ? { ...m, fields: m.fields.map((f) => (f.key === key ? (to(f as Field) as typeof f) : f)) }
      : m,
  ),
});

export const PAID = ['two', 'one', 'three'] as const;
export type Paid = (typeof PAID)[number];
/** How a quote is paid, for each way: what a new one holds before anyone touches it. */
export const paidIn = (file: AppFile, paid: Paid, locale: Locale): AppFile => {
  const t = inWords(locale);
  const parts = {
    one: [],
    two: [
      { label: t('Acompte', 'Deposit'), percent: 30 },
      { label: t('Solde', 'Balance'), percent: 70 },
    ],
    three: [
      { label: t('À la commande', 'With the order'), percent: 30 },
      { label: t('À mi-chemin', 'Half way'), percent: 40 },
      { label: t('À la fin', 'At the end'), percent: 30 },
    ],
  }[paid];
  if (!parts.length) return file;
  return withField(file, salesTable('quotes'), 'parts', (f) => ({
    ...(f as FieldInput),
    ...({ start: { value: parts } } as object),
  }));
};
