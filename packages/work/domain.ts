import { Condition, Fields } from '@kete/base';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Time } from './clock.ts';

const Slug = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const Right = z.enum(['alone', 'ask', 'never']);
export type Right = z.infer<typeof Right>;
const Rights = z.record(Slug, Right);

/** What one knows how to do, written once and followed each time. */
const Skills = z
  .array(z.object({ name: z.string().trim().min(1).max(60), text: z.string().trim().max(20_000) }))
  .max(40)
  .default([]);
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

export const Attribution = z.object({
  name: z.string().trim().min(1).max(80),
  /** What must be done, and when it is well done. */
  purpose: z.string().trim().min(1).max(4000),
  holder: Someone,
  /** When, never who. What happens in a matter, or what starts one. */
  wake: z
    .object({
      facts: z.array(Slug).max(8).default([]),
      mode: z.enum(['any', 'all']).default('any'),
      start: Start.optional(),
    })
    .refine((w) => w.facts.length > 0 || !!w.start, 'nothing wakes it'),
  result: z.object({
    fact: Slug,
    /** How people call it, when the short name is not enough. */
    title: z.string().trim().max(60).default(''),
    fields: Fields.min(1),
    /** A person reads it, corrects it and accepts it before it wakes anyone. */
    review: z.boolean().default(false),
  }),
  /** Narrows or widens the agent's own rights for this attribution. */
  rights: Rights.default({}),
});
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
  wake: Attribution['wake'],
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
