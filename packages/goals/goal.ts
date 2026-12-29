import { Condition } from '@kete/base';
import { z } from 'zod';

const Text = z.string().trim().min(1).max(300);
const Unit = z.string().trim().max(40).default('');

/** What is counted among the records of one model. */
export const Count = z
  .object({
    model: z.uuid(),
    /** `share`: those that are `good` among all those looked at, out of a hundred. */
    of: z.enum(['count', 'sum', 'average', 'share']).default('count'),
    /** What is added up. Counting needs none. */
    field: z.string().max(40).optional(),
    /** Only the records whose day, in this field, is not before the goal begins. */
    since: z.string().max(40).optional(),
    /** The records looked at. */
    where: z.array(Condition).max(10).default([]),
    good: z.array(Condition).max(10).default([]),
  })
  .refine((c) => (c.of === 'sum' || c.of === 'average') === !!c.field, 'a field to add up')
  .refine((c) => (c.of === 'share') === c.good.length > 0, 'what makes a good one');
export type Count = z.infer<typeof Count>;

/** Beside the result: said in words, and followed when it has a bound. */
const Beside = z.object({
  text: Text,
  count: Count.nullable().default(null),
  bound: z.number().finite().nullable().default(null),
  unit: Unit,
});
const Side = z.enum(['least', 'most']);

export const GoalDefinition = z
  .object({
    text: Text,
    /** Held in full, or aiming high. */
    kind: z.enum(['firm', 'bold']).default('firm'),
    /** At least this, or at most this. */
    side: Side.default('least'),
    from: z.number().finite().default(0),
    target: z.number().finite(),
    unit: Unit,
    start: z.iso.date(),
    by: z.iso.date(),
    /** The person who answers for it. */
    owner: z.string().min(1).max(80),
    /** Null: a person writes the figure. */
    count: Count.nullable().default(null),
    /** What one controls. */
    lever: Beside.nullable().default(null),
    /** What must not be harmed. */
    guard: Beside.extend({ side: Side.default('most') })
      .nullable()
      .default(null),
    /** The larger goal it is for. */
    serves: z.uuid().nullable().default(null),
  })
  .refine((g) => g.start < g.by, { path: ['by'], message: 'ends before it begins' });
export type GoalDefinition = z.infer<typeof GoalDefinition>;

export const Place = z.object({ kind: z.string().regex(/^[a-z][a-z_]{0,19}$/), id: z.uuid() });
export type Place = z.infer<typeof Place>;

/** The three figures of a goal. */
export const PARTS = ['goal', 'lever', 'guard'] as const;
export type PartOf = (typeof PARTS)[number];
export interface Hand {
  value: number;
  by: string;
  on: string;
}
export const HOW = ['yes', 'if', 'no', 'kept', 'changed', 'paused'] as const;
export interface Word {
  who: string;
  how: (typeof HOW)[number];
  text: string;
  at: Date;
}
export interface Point {
  day: string;
  value: number;
}
export interface Goal {
  id: string;
  place: Place;
  definition: GoalDefinition;
  hands: Partial<Record<PartOf, Hand>>;
  paused: boolean;
  /** The last thing said of it. */
  last: Word | null;
  /** Its last known figure. */
  known: Point | null;
}
