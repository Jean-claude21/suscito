// What a company asks of people who have no account: its own words, over the fields of one table.
import { type Field, isDerived, type Model } from '@kete/base';
import { KeteError } from '@kete/core';
import { z } from 'zod';

/** Kept with the page: nothing here is a record. */
export const PublicForm = z.strictObject({
  title: z.string().trim().min(1).max(120),
  intro: z.string().trim().max(2000).default(''),
  fields: z
    .array(
      z.strictObject({
        key: z.string().max(40),
        /** What it is called outside. */
        label: z.string().trim().min(1).max(120),
        help: z.string().trim().max(200).default(''),
        required: z.boolean().default(false),
      }),
    )
    .max(40)
    .refine((all) => new Set(all.map((f) => f.key)).size === all.length, 'duplicate_key'),
  /** Read once the answer has left. */
  thanks: z.string().trim().max(1000).default(''),
  /** What the answers are for, and where to write to the company: said before anyone answers. */
  purpose: z.string().trim().max(600).default(''),
  contact: z.union([z.literal(''), z.email().max(200)]).default(''),
});
export type PublicForm = z.output<typeof PublicForm>;

const live = (model: Model) => model.fields.filter((f) => !f.archived);
const starts = (f: Field) => ('start' in f ? f.start : undefined);

/**
 * What may be asked outside. Never what would show something of the company: another record, someone, a
 * number, where a record stands. Nor a value held by one record alone: a refusal would tell a stranger
 * who is already known here.
 */
export const offered = (model: Model): Field[] =>
  live(model).filter(
    (f) =>
      ['text', 'number', 'money', 'date', 'choice', 'checkbox'].includes(f.kind) &&
      !isDerived(f) &&
      !('unique' in f && f.unique) &&
      !(f.kind === 'choice' && f.step) &&
      f.key !== model.freeze?.field,
  );

/** What the table claims and nobody would give: with one of those, the form can receive nothing. */
export function lacking(model: Model, form: Pick<PublicForm, 'fields'>): Field[] {
  const open = new Set(offered(model).map((f) => f.key));
  const given = new Set(form.fields.flatMap((f) => (open.has(f.key) ? [f.key] : [])));
  return live(model).filter((f) => {
    if (!f.required || f.show || isDerived(f) || given.has(f.key)) return false;
    const start = starts(f);
    // Whoever makes it is nobody here, and what it leads to is not asked.
    return !start || 'by' in start || ('now' in start && f.kind === 'who');
  });
}

const INSIDE = ['start', 'section', 'help', 'show'];
/** The fields as a stranger reads them, in the order of the form. */
export function asked(model: Model, form: PublicForm): Field[] {
  const can = offered(model);
  const keys = new Set(form.fields.map((f) => f.key));
  return form.fields.flatMap((own) => {
    const f = can.find((x) => x.key === own.key);
    if (!f) return [];
    // What it starts with, its section and its help stay inside.
    const rest = Object.entries(f).filter(([k]) => !INSIDE.includes(k));
    const when = f.show?.filter((c) => keys.has(c.field));
    return [
      {
        ...Object.fromEntries(rest),
        label: own.label,
        ...(own.help && { help: own.help }),
        required: own.required || f.required,
        ...(when?.length && { show: when }),
      } as Field,
    ];
  });
}

/** To begin with: all that may be asked, as the table names it. */
export const firstForm = (model: Model, name: string): PublicForm => ({
  title: name.slice(0, 120),
  intro: '',
  fields: offered(model)
    .slice(0, 40)
    .map(({ key, label, help = '', required }) => ({ key, label, help, required })),
  thanks: '',
  purpose: '',
  contact: '',
});

/** Refuses to open what could receive nothing, or what does not say why it asks. */
export function mayOpen(model: Model, form: PublicForm): void {
  const names = lacking(model, form).map((f) => f.label);
  if (names.length) throw new KeteError('form_lacks', 422, { lacks: names.join(', ') });
  if (!asked(model, form).length) throw new KeteError('form_empty', 422);
  if (!form.purpose || !form.contact) throw new KeteError('form_says_nothing', 422);
}
