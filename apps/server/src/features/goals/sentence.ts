// A sentence becomes a goal to read again: what counts it is looked for among the tables of the company.
import type { Condition, Field, Model } from '@kete/base';
import type { Count, GoalDefinition } from '@kete/goals';
import type { Question } from '@kete/work';
import { z } from 'zod';

const short = z
  .string()
  .default('')
  .transform((s) => s.trim().slice(0, 300));
const Only = z
  .array(z.object({ field: z.string(), values: z.array(z.string()).default([]) }))
  .default([])
  .catch([]);
const Proposed = z.object({
  text: short,
  kind: z.enum(['commitment', 'ambition']).catch('commitment'),
  side: z.enum(['at_least', 'at_most']).catch('at_least'),
  target: z.number().finite().nullable().default(null).catch(null),
  unit: short.transform((s) => s.slice(0, 40)),
  by: z.iso.date().nullable().default(null).catch(null),
  table: z.string().default(''),
  measure: z.enum(['count', 'sum', 'average', 'share']).catch('count'),
  field: z.string().default(''),
  day: z.string().default(''),
  only: Only,
  good: Only,
  lever: short,
  guard: short,
});

const text = (description: string) => ({ type: 'string', description });
const only = (description: string) => ({
  type: 'array',
  description,
  items: {
    type: 'object',
    properties: {
      field: text('The name of a field with choices, exactly.'),
      values: { type: 'array', items: { type: 'string' }, description: 'Some of its choices.' },
    },
    required: ['field', 'values'],
  },
});

const told = (f: Field) =>
  f.kind === 'choice' ? `${f.label} (choices: ${f.options.join(' / ')})` : `${f.label} (${f.kind})`;

export const askGoal = (said: string, models: Model[], today: string): Question => ({
  told: `You turn a sentence into a goal an organisation can follow. A person says what they want to reach, and by when. You also look among the tables of the organisation for what would count it.
- Write "text", "unit", "lever" and "guard" in the language of the person's sentence. Short, plain words. "text" says the goal with its number, without what must not be harmed.
- Say only what the sentence says. A number in words is a number: "five" is 5. No number in it: "target" is null. No date and no moment in it: "by" is null. Today is ${today}; "by June" is the last day of the next June.
- "table": the one whose records are exactly what the sentence counts, named exactly. When no table keeps that, leave it empty: a person will write the figure. Never take a table that only comes near. A wish with nothing to count in it, such as to be better at something, has no table.
- "measure": "count" for a number of things, "sum" for an amount or a quantity added up, "average", or "share" for so many out of a hundred, or out of ten. A share is given out of a hundred.
- "field": for a sum or an average only, the field added up. "day": the date field that says when the thing counted happened, when only what happens from now on counts; otherwise empty. A day on which something is due, planned or expected is never that one.
- "only": what limits the records looked at. When the sentence speaks of things finished, won, paid or in any other state, and a field has a choice that says so, that choice is always there, whatever the languages: without it, all the records would be counted. "good": for a share only, what makes one of them good. Use choices that exist, exactly.
- "at_most" when less is better: a delay, a cost, complaints.
- "ambition" only when the sentence aims far beyond what is usual or says so.
- "guard": what the sentence says must not be harmed; otherwise empty. "lever": one thing these people do themselves, each week, that leads there; it does not depend on others.`,
  read: `# The tables\n${
    models
      .map(
        (m) =>
          `${m.name}: ${m.fields
            .filter((f) => !f.archived)
            .map((f) => told(f as Field))
            .join('; ')}`,
      )
      .join('\n') || 'None.'
  }\n\n# What the person wants\n${said}`,
  shape: {
    type: 'object',
    properties: {
      language: text("The language of the person's sentence."),
      text: text('The goal, in one sentence.'),
      kind: { type: 'string', enum: ['commitment', 'ambition'] },
      side: { type: 'string', enum: ['at_least', 'at_most'] },
      target: {
        type: ['number', 'null'],
        description: 'The number to reach, also when the sentence writes it in words.',
      },
      unit: text('What the number counts, in one or two words. Empty for a share.'),
      by: { type: ['string', 'null'], description: 'The day, as 2027-06-30.' },
      table: text('The table that keeps what is counted, or nothing.'),
      measure: { type: 'string', enum: ['count', 'sum', 'average', 'share'] },
      field: text('The field added up, or nothing.'),
      day: text('The date field that says when it happened, never when it is due; or nothing.'),
      only: only('What limits the records looked at.'),
      good: only('For a share: what makes a good one.'),
      lever: text('What they can do themselves.'),
      guard: text('What must not be harmed, or nothing.'),
    },
    required: ['language', 'text', 'kind', 'side', 'target', 'unit', 'by', 'table', 'measure'],
  },
  within: 30_000,
});

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
/** What a person reads again: what was not said is left open. */
export type GoalDraft = Pick<GoalDefinition, 'text' | 'kind' | 'side' | 'unit'> & {
  target: number | null;
  by: string | null;
  count: Count | null;
  lever: string;
  guard: string;
};

/** What was proposed, kept only where it means something: a wrong count is worse than none. */
export function goalFrom(raw: unknown, models: Model[]): GoalDraft {
  const p = Proposed.parse(raw);
  const model = p.table ? models.find((m) => fold(m.name) === fold(p.table)) : undefined;
  const fields = (model?.fields ?? []).filter((f) => !f.archived) as Field[];
  const named = (name: string, ...kinds: Field['kind'][]) =>
    name ? fields.find((f) => fold(f.label) === fold(name) && kinds.includes(f.kind)) : undefined;
  let whole = !!model;
  const conditions = (all: z.output<typeof Only>): Condition[] =>
    all.flatMap(({ field, values }) => {
      const f = named(field, 'choice');
      const known =
        f?.kind === 'choice'
          ? f.options.filter((o) => values.some((v) => fold(v) === fold(o)))
          : [];
      if (!f || !known.length) {
        whole = false;
        return [];
      }
      return [{ field: f.key, is: 'any' as const, value: known }];
    });
  const adds = p.measure === 'sum' || p.measure === 'average';
  const field = adds ? named(p.field, 'number', 'money') : undefined;
  const where = conditions(p.only);
  const good = p.measure === 'share' ? conditions(p.good) : [];
  if ((adds && !field) || (p.measure === 'share' && !good.length)) whole = false;
  const since = named(p.day, 'date');
  const share = p.measure === 'share';
  return {
    text: p.text,
    kind: p.kind === 'ambition' ? 'bold' : 'firm',
    side: p.side === 'at_most' ? 'most' : 'least',
    target: p.target,
    by: p.by,
    unit: whole && share ? '%' : p.unit,
    count:
      whole && model
        ? {
            model: model.id,
            of: p.measure,
            where,
            good,
            ...(field && { field: field.key }),
            ...(since && !share && { since: since.key }),
          }
        : null,
    lever: p.lever,
    guard: p.guard,
  };
}
