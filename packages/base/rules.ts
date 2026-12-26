// What must stay true of the records of a model.
import { KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { type Access, hiddenKeys } from './access.ts';
import type { Field, StoredField } from './fields.ts';
import type { ModelRow } from './model.ts';
import type { Effect } from './ops.ts';
import { Condition, conditionSql, Params } from './query.ts';

/** A sentence a person can read, and what it asks: `hold`, for the records where `when` is true. */
export const Rule = z.object({
  key: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  /** Said as it is to whoever breaks it. */
  name: z.string().trim().min(1).max(160),
  when: z.array(Condition).max(5).default([]),
  hold: z.array(Condition).min(1).max(5),
});
export type Rule = z.infer<typeof Rule>;
export const Rules = z
  .array(Rule)
  .max(20)
  .refine((list) => new Set(list.map((r) => r.key)).size === list.length, 'duplicate_key');

const named = (rule: Rule) => [
  ...new Set([...rule.when, ...rule.hold].flatMap((c) => [c.field, ...(c.than ? [c.than] : [])])),
];

/** The rules someone may read: one that names a field hidden from them is not among them. */
export const seenRules = (access: Access, model: string, rules: Rule[]) => {
  const hidden = hiddenKeys(access, model);
  return hidden.length ? rules.filter((r) => !named(r).some((k) => hidden.includes(k))) : rules;
};

const live = (fields: StoredField[]) => fields.filter((f) => !f.archived);

/**
 * Whether a record breaks a rule. What is empty breaks nothing, unless the rule asks for it: a box
 * alone has no empty, only unchecked.
 */
function brokenSql(fields: Field[], rule: Rule, params: Params): string {
  const holds = rule.hold.map((c) => {
    const sql = `(${conditionSql(fields, c, params)}) is true`;
    const kind = fields.find((f) => f.key === c.field)!.kind;
    if (c.is === 'empty' || c.is === 'filled' || kind === 'checkbox') return sql;
    const absent = [c.field, ...(c.than ? [c.than] : [])].map(
      (key) => `not (values ? ${params.add(key)}::text)`,
    );
    return `(${[sql, ...absent].join(' or ')})`;
  });
  const when = rule.when.map((c) => `(${conditionSql(fields, c, params)}) is true`);
  return [...when, `not (${holds.join(' and ')})`].join(' and ');
}

/** Refuses rules that name what is not there, or compare what cannot be. */
export function checkRules(fields: StoredField[], rules: Rule[]): void {
  for (const rule of rules) brokenSql(live(fields), rule, new Params());
}

/**
 * Claims the rules of what was just written: on a new record, and when a field that a rule names
 * moved. A record made before a rule stays as it is.
 */
export async function claimRules(
  tx: Scoped,
  access: Access,
  models: Map<string, ModelRow>,
  effects: Effect[],
): Promise<void> {
  // The last word on each record: several writings of one change may hold only together.
  const moved = new Map<string, { model: string; made: boolean; keys: Set<string> }>();
  for (const e of effects) {
    if (e.on !== 'record') continue;
    if (!e.after) {
      moved.delete(e.id);
      continue;
    }
    const one = moved.get(e.id) ?? { model: e.model, made: !e.before, keys: new Set<string>() };
    for (const key of new Set([
      ...Object.keys(e.before?.values ?? {}),
      ...Object.keys(e.after.values),
    ]))
      if (JSON.stringify(e.before?.values[key]) !== JSON.stringify(e.after.values[key]))
        one.keys.add(key);
    moved.set(e.id, one);
  }
  for (const [id, model] of models) {
    const own = [...moved].filter(([, m]) => m.model === id);
    for (const rule of own.length ? model.rules : []) {
      const ids = own
        .filter(([, m]) => m.made || named(rule).some((key) => m.keys.has(key)))
        .map(([record]) => record);
      if (!ids.length) continue;
      const params = new Params();
      const { rows } = await tx.query<{ id: string }>(
        `select id from records where id = any(${params.add(ids)}::uuid[])
           and ${brokenSql(live(model.fields), rule, params)} limit 1`,
        params.list,
      );
      if (!rows[0]) continue;
      const { name, when, hold } = rule;
      throw new KeteError(
        'rule_broken',
        422,
        // Whoever cannot see a field is not told of it, only that something does not fit.
        seenRules(access, id, [rule]).length ? { rule: name, when, hold } : {},
      );
    }
  }
}

export interface Breaches {
  count: number;
  /** Some of them, by name. */
  records: { id: string; title: string }[];
}

/** How many real records do not follow a rule, and some of them. */
export async function breaches(
  tx: Scoped,
  model: string,
  fields: StoredField[],
  rule: Rule,
): Promise<Breaches> {
  const params = new Params();
  const { rows } = await tx.query<{ id: string; title: string; n: number }>(
    `select id, title, (count(*) over ())::int as n from records
     where model_id = ${params.add(model)}::uuid and deleted_at is null
       and ${brokenSql(live(fields), rule, params)} order by created_at desc, id limit 3`,
    params.list,
  );
  return { count: rows[0]?.n ?? 0, records: rows.map(({ id, title }) => ({ id, title })) };
}
