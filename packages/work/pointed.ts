// What one had under one's eyes, or showed with a finger, when one wrote. An address and never a copy: the
// agent reads it itself, as it is when it answers, and with its own rights.
import { Condition, Measure, Part } from '@kete/base';
import { z } from 'zod';

const Held = z.object({
  /** What it is called there, when several stand together. */
  label: z.string().trim().max(120).optional(),
  model: z.uuid(),
  /** One record. Without it, those that meet the conditions. */
  record: z.uuid().optional(),
  /** One field of this record. */
  field: z.string().max(40).optional(),
  where: z.array(Condition).max(40).default([]),
  /** Counted, added up or shared out, rather than listed. */
  measure: Measure.optional(),
  parts: z.array(Part).max(2).default([]),
});
export type HeldThere = z.infer<typeof Held>;
export const Pointed = z.object({
  label: z.string().trim().min(1).max(120),
  /** A page may show several things at once. */
  holds: z.array(Held).max(12).default([]),
});
export type Pointed = z.infer<typeof Pointed>;
export type PointedInput = z.input<typeof Pointed>;

const readWith = (h: HeldThere) =>
  h.record
    ? {
        read_with: 'read_record',
        record: h.record,
        ...(h.field && { field: h.field }),
      }
    : h.measure || h.parts.length
      ? {
          read_with: 'summarize_records',
          model: h.model,
          where: h.where,
          measure: h.measure ?? { of: 'count' },
          parts: h.parts,
        }
      : { read_with: 'list_records', model: h.model, where: h.where };

/** As an agent reads it: which tool gives it, and what to ask. */
export const tellPointed = ({ label, holds }: Pointed) => ({
  what: label,
  ...(holds.length && {
    holds: holds.map((h) => ({ ...(h.label && { called: h.label }), ...readWith(h) })),
  }),
});
export const POINTED_WORDS =
  'When a message has `looking_at`, that is what they had before their eyes when they wrote it: "this", "it", "here" are that. Read it first with the tool it names and the same values, whatever its name seems to say.';
