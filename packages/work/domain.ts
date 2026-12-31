import { Condition, Fields } from '@kete/base';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Time } from './clock.ts';

const Slug = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const Right = z.enum(['alone', 'ask', 'never']);
export type Right = z.infer<typeof Right>;
const Rights = z.record(Slug, Right);

/** What one knows how to do, by its id: a skill is written once and given to several. */
const Skills = z.array(z.uuid()).max(40).default([]);
export const Someone = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('agent'), id: z.uuid() }),
  z.object({ kind: z.literal('person'), id: z.string().min(1).max(80) }),
]);

export const AgentDefinition = z.object({
  name: z.string().trim().min(1).max(60),
  /** In a few words, for the people. */
  role: z.string().trim().max(200).default(''),
  /** How it works, for the agent itself. */
  instructions: z.string().trim().max(20_000).default(''),
  skills: Skills,
  /** What it may do in the base. */
  access: z
    .object({
      level: z.enum(['read', 'propose', 'write']),
      models: z
        .record(
          z.uuid(),
          z.object({
            see: z.boolean().optional(),
            write: z.boolean().optional(),
            hidden: z.array(z.string()).optional(),
          }),
        )
        .optional(),
    })
    .default({ level: 'write' }),
  rights: Rights.default({}),
  /** Where it thinks, and with which program. Nothing said: wherever its owner has one ready. */
  thinks: z
    .object({
      place: z.string().trim().min(1).max(80).optional(),
      program: z.string().trim().min(1).max(40).optional(),
    })
    .default({}),
});
export type AgentDefinition = z.infer<typeof AgentDefinition>;

/** What the engine itself publishes when it is not a message that starts the work. */
export const RECORD_MOVED = 'record_moved';
export const HOUR_CAME = 'hour_came';

/** Starts in a matter of its own: a record is made or changes, or the hour comes. */
const RecordStart = z.object({
  on: z.literal('record'),
  model: z.uuid(),
  /** `changed`: made or changed. */
  change: z.enum(['created', 'changed']).default('changed'),
  /** Only when this one moves. */
  field: z.string().max(40).optional(),
  where: z.array(Condition).max(10).default([]),
});
const Start = z.discriminatedUnion('on', [RecordStart, Time]);
export type Start = z.infer<typeof Start>;

/** Nobody: the engine does it as soon as it is woken. */
const Auto = z.object({ kind: z.literal('auto'), id: z.literal('auto').default('auto') });
export const Holder = z.discriminatedUnion('kind', [...Someone.options, Auto]);
export type Holder = z.infer<typeof Holder>;

const Key = z.string().max(40);
/** Where a value comes from. A field is read on the record the step starts from. */
export const From = z.union([
  /** Or, with `by`, on what this link leads to. */
  z.strictObject({ read: Key, by: Key.optional() }),
  /** In a result that woke it. */
  z.strictObject({ said: Key, fact: Slug }),
  /** In the line it is made for. */
  z.strictObject({ column: Key }),
  /** The record itself: a link that leads to it. */
  z.strictObject({ self: z.literal(true) }),
  /** So many days from the day it is. */
  z.strictObject({ day: z.number().int().min(-3660).max(3660) }),
  z.strictObject({
    value: z.union([
      z.string().max(2000),
      z.number(),
      z.boolean(),
      z.array(z.string().max(500)).max(60),
    ]),
  }),
]);
export type From = z.infer<typeof From>;

const doing = {
  values: z.record(Key, From),
  /** Who answers for it: told when it does not go through, and asked before when `agree` is said. */
  who: z.string().min(1).max(80),
  agree: z.boolean().default(false),
};
/** What a step does by itself in the base. */
export const Does = z.discriminatedUnion('kind', [
  z.object({
    ...doing,
    kind: z.literal('make'),
    model: z.uuid(),
    /** One for each line, of the record or of what a link leads to. */
    each: z
      .object({ lines: Key, by: Key.optional(), where: z.array(Condition).max(5).default([]) })
      .optional(),
    /** Each time it is woken. Without it, once for one record. */
    again: z.boolean().default(false),
  }),
  z.object({
    ...doing,
    kind: z.literal('change'),
    /** What this link leads to, instead of the record itself. */
    by: Key.optional(),
  }),
]);
export type Does = z.infer<typeof Does>;

/** What a result must hold to wake it. */
const When = Condition.extend({ fact: Slug });
/** How long it waits: from the moment it is woken, or from a date of the record, before or after. */
export const After = z
  .object({
    n: z.number().int().min(-3660).max(3660),
    unit: z.enum(['hour', 'day']),
    from: Key.optional(),
  })
  .refine((a) => a.from !== undefined || a.n > 0, 'nothing to wait for');
export type After = z.infer<typeof After>;

const Shape = z.object({
  name: z.string().trim().min(1).max(80),
  /** What must be done, and when it is well done. */
  purpose: z.string().trim().max(4000).default(''),
  holder: Holder,
  /** What it does when nobody holds it. */
  does: Does.optional(),
  /** When, never who. What happens in a matter, or what starts one. */
  wake: z
    .object({
      facts: z.array(Slug).max(8).default([]),
      mode: z.enum(['any', 'all']).default('any'),
      start: Start.optional(),
      when: z.array(When).max(10).default([]),
      after: After.optional(),
    })
    .refine((w) => w.facts.length > 0 || !!w.start, 'nothing wakes it'),
  result: z.object({
    fact: Slug,
    /** How people call it, when the short name is not enough. */
    title: z.string().trim().max(60).default(''),
    /** A step that nobody holds gives the record it made or changed. */
    /** None for a step nobody holds: it gives the record it made or changed. */
    fields: Fields.default([]),
    /** A person reads it, corrects it and accepts it before it wakes anyone. */
    review: z.boolean().default(false),
  }),
  /** Narrows or widens the agent's own rights for this attribution. */
  rights: Rights.default({}),
});
export const Attribution = Shape.refine(
  (a) => (a.holder.kind === 'auto') === !!a.does,
  'who does it, or what is done',
).refine((a) => !!a.does || (a.purpose.length > 0 && a.result.fields.length > 0), 'incomplete');
export type Attribution = z.infer<typeof Attribution>;

/** What one wants to reach. With numbers, how far it is can be shown. */
export const Objective = z.object({
  text: z.string().trim().min(1).max(300),
  now: z.number().finite().default(0),
  target: z.number().finite().positive().optional(),
  unit: z.string().trim().max(40).default(''),
  by: z.iso.date().optional(),
});
export type Objective = z.infer<typeof Objective>;

/** A place in a team. It stays when whoever holds it changes. */
export const TeamRole = z.object({
  id: z.uuid().default(() => randomUUID()),
  name: z.string().trim().min(1).max(60),
  does: z.string().trim().max(1000).default(''),
  /** One of the members, or no one for now. */
  who: z.string().max(80).nullable().default(null),
});
export type TeamRole = z.infer<typeof TeamRole>;

/** Agents and people gathered for one purpose. What it knows, each of its agents knows. */
export const TeamDefinition = z.object({
  name: z.string().trim().min(1).max(60),
  purpose: z.string().trim().max(4000).default(''),
  members: z.array(Someone).max(60).default([]),
  /** The one of them who leads it. */
  lead: z.string().max(80).nullable().default(null),
  roles: z.array(TeamRole).max(40).default([]),
  objective: Objective.nullable().default(null),
  skills: Skills,
});
export type TeamDefinition = z.infer<typeof TeamDefinition>;

/** Without a rule, a person is asked. */
export const rightOf = (
  action: string,
  agent: { rights: Record<string, Right> },
  attribution?: { rights: Record<string, Right> },
): Right => attribution?.rights[action] ?? agent.rights[action] ?? 'ask';

const ORDER: Right[] = ['never', 'ask', 'alone'];
/** What both allow. */
export const most = (a: Right, b: Right): Right =>
  ORDER[Math.min(ORDER.indexOf(a), ORDER.indexOf(b))]!;

export interface FactRef {
  name: string;
  version: number;
}
export interface FactLink extends FactRef {
  run: string | null;
}

export const latest = <F extends FactRef>(facts: F[]): Map<string, F> => {
  const map = new Map<string, F>();
  for (const f of facts) if ((map.get(f.name)?.version ?? 0) < f.version) map.set(f.name, f);
  return map;
};

/** What wakes an attribution when `name` has just been published; undefined when it still waits. */
export function wakeUp(
  wake: Pick<Attribution['wake'], 'facts' | 'mode'>,
  name: string,
  facts: FactRef[],
): FactRef[] | undefined {
  if (!wake.facts.includes(name)) return undefined;
  const now = latest(facts);
  const wanted = wake.mode === 'all' ? [...wake.facts].sort() : [name];
  const found = wanted.map((n) => now.get(n));
  if (found.some((f) => !f)) return undefined;
  return found.map((f) => ({ name: f!.name, version: f!.version }));
}

export const wakeKey = (attribution: string, woken: FactRef[], suffix = '') =>
  [attribution, ...woken.map((f) => `${f.name}:${f.version}`), suffix].filter(Boolean).join('|');

/**
 * Where a run stands when facts moved after it: `stale` when what woke it has a newer version,
 * `held` when something further up is being worked out again and may well come back the same.
 */
export function standing(
  facts: FactLink[],
  runs: { id: string; woken: FactRef[] }[],
): Map<string, 'fresh' | 'held' | 'stale'> {
  const now = latest(facts);
  const byId = new Map(runs.map((r) => [r.id, r]));
  const done = new Map<string, 'fresh' | 'held' | 'stale'>();
  const read = (id: string): 'fresh' | 'held' | 'stale' => {
    const known = done.get(id);
    if (known) return known;
    done.set(id, 'fresh'); // a circle ends here
    const woken = byId.get(id)?.woken ?? [];
    let state: 'fresh' | 'held' | 'stale' = 'fresh';
    for (const f of woken) {
      const last = now.get(f.name);
      if (last && last.version > f.version) {
        state = 'stale';
        break;
      }
      if (last?.run && read(last.run) !== 'fresh') state = 'held';
    }
    done.set(id, state);
    return state;
  };
  for (const r of runs) read(r.id);
  return done;
}
