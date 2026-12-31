import { z } from 'zod';
import { ModelFields, type StoredField } from './fields.ts';
import { Freeze } from './freeze.ts';
import type { Value, Values } from './values.ts';
import { type Rule, Rules } from './rules.ts';

/**
 * Where a value comes from. `sent`: written by someone outside, that nobody here checked. `confirmed`: a
 * person checked what was read, deduced or sent. `step`: written by a rule someone set, from what is sure.
 */
export const Source = z.object({
  how: z.enum(['said', 'read', 'deduced', 'sent', 'confirmed', 'step']),
  from: z.string().max(200).optional(),
  excerpt: z.string().max(400).optional(),
});
export type Source = z.infer<typeof Source>;
export type Sources = Record<string, Source>;

const values = z.record(z.string().max(40), z.unknown());
const sources = z.record(z.string().max(40), Source).default({});
/** What came by itself, kept so that it is the same when accepted later. Never taken from outside. */
const starts = z.custom<Record<string, Value | null>>(() => true).optional();
const name = z.string().trim().min(1).max(60);
const description = z.string().trim().max(400);
/** The version read before writing: a newer one means someone wrote in between. */
const expect = z.number().int().positive().optional();

export const Op = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('model.create'),
    id: z.uuid().optional(),
    name,
    description: description.default(''),
    fields: ModelFields,
    rules: Rules.optional(),
    freeze: Freeze.nullable().optional(),
  }),
  z.object({
    kind: z.literal('model.update'),
    model: z.uuid(),
    name: name.optional(),
    description: description.optional(),
    fields: ModelFields.optional(),
    rules: Rules.optional(),
    freeze: Freeze.nullable().optional(),
    expect,
  }),
  z.object({ kind: z.literal('model.delete'), model: z.uuid() }),
  z.object({
    kind: z.literal('record.create'),
    id: z.uuid().optional(),
    model: z.uuid(),
    values,
    sources,
    starts,
    /** Whose it is. Never taken from outside. */
    made: z.string().max(80).optional(),
  }),
  z.object({
    kind: z.literal('record.update'),
    record: z.uuid(),
    values,
    sources,
    starts,
    expect,
  }),
  z.object({
    kind: z.literal('record.confirm'),
    record: z.uuid(),
    keys: z.array(z.string().max(40)).min(1).max(80),
  }),
  z.object({ kind: z.literal('record.delete'), record: z.uuid() }),
]);
export type Op = z.infer<typeof Op>;
export type OpInput = z.input<typeof Op>;

export interface ModelState {
  name: string;
  description: string;
  fields: StoredField[];
  /** Absent when there are none. */
  rules?: Rule[];
  freeze?: Freeze;
}
export interface RecordState {
  values: Values;
  sources: Sources;
}

/** What an operation did, with enough to show it and to undo it exactly. */
export type Effect =
  | { on: 'model'; id: string; before: ModelState | null; after: ModelState | null }
  | {
      on: 'record';
      id: string;
      model: string;
      before: RecordState | null;
      after: RecordState | null;
    };
