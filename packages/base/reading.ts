// Reading the base, as far as an access sees it.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { type Access, reachSql, seenFields, sees, without } from './access.ts';
import { type Field, isUnique, ModelFields, type StoredField } from './fields.ts';
import type { Values } from './values.ts';
import { seenFreeze } from './freeze.ts';
import { type Breaches, breaches, checkRules, Rules, seenRules } from './rules.ts';
import { doubles } from './unique.ts';
import {
  Condition,
  conditionSql,
  Counts,
  measureSql,
  pageSql,
  Params,
  partSql,
  Query,
  Summary,
  writeCursor,
} from './query.ts';
import {
  type Model,
  type ModelRow,
  MODEL,
  type EntryRow,
  type Entry,
  ENTRY,
  parse,
  lockModel,
  type ChangeState,
  type Change,
  type ChangeRow,
  CHANGE,
  outOfReach,
  view,
} from './model.ts';

/** A file, a person or an agent that a record names, and where. */
export interface Named {
  kind: 'file' | 'who';
  id: string;
  record: string;
  key: string;
  /** Only a picture is right there. */
  pictures?: boolean;
}

export interface Group {
  /** One per part. Null: nothing there. */
  keys: (string | null)[];
  count: number;
  /** Exact, as text. Null when nothing could be measured. */
  value: string | null;
}

export interface SummaryResult {
  total: Omit<Group, 'keys'>;
  /** Records left out of the measure, for their currency is another one. */
  apart: number;
  groups: Group[];
  /** There are more groups than these. */
  more: boolean;
}

/** Enough for a year of days; beyond, nobody reads it. */
const GROUPS = 400;

export async function models(tx: Scoped, access: Access): Promise<Model[]> {
  const { rows } = await tx.query<ModelRow>(
    `select ${MODEL} from models where deleted_at is null order by created_at, id`,
  );
  return rows
    .filter((m) => sees(access, m.id))
    .map(({ deleted: _, freeze, ...m }) => ({
      ...m,
      freeze: seenFreeze(access, m.id, freeze ?? undefined),
      fields: seenFields(access, m.id, m.fields),
      rules: seenRules(access, m.id, m.rules),
    }));
}

const show = (access: Access, fields: StoredField[], { deleted: _, ...e }: EntryRow): Entry => {
  const keys = new Set(seenFields(access, e.model, fields).map((f) => f.key));
  const gone = [...Object.keys(e.values), ...Object.keys(e.sources)].filter((k) => !keys.has(k));
  return { ...e, values: without(e.values, gone), sources: without(e.sources, gone) };
};

async function reached(tx: Scoped, access: Access, ids: string[]): Promise<Entry[]> {
  const params = new Params();
  const { rows } = await tx.query<EntryRow & { fields: StoredField[] }>(
    `select r.*, m.fields from (
       select ${ENTRY} from records where id = any(${params.add(ids)}::uuid[])
         and deleted_at is null and ${reachSql(access, params)}) r
     join models m on m.id = r.model`,
    params.list,
  );
  return rows.map(({ fields, ...entry }) => show(access, fields, entry));
}

/** Several at once, by id: what this access sees of those still there. */
export async function readMany(
  tx: Scoped,
  access: Access,
  ids: string[],
): Promise<Map<string, Entry['values']>> {
  const entries = await reached(tx, access, [...new Set(ids)]);
  return new Map(entries.map((e) => [e.id, e.values]));
}

export async function get(tx: Scoped, access: Access, id: string): Promise<Entry> {
  const [entry] = await reached(tx, access, [parse(z.uuid(), id)]);
  if (!entry) throw new KeteError('record_unknown', 404);
  return entry;
}

async function filtered<Q extends z.infer<typeof Query | typeof Summary | typeof Counts>>(
  tx: Scoped,
  access: Access,
  query: Q,
) {
  const model = await lockModel(tx, access, query.model, false);
  const fields = seenFields(access, model.id, model.fields);
  const params = new Params();
  const where = [
    `model_id = ${params.add(model.id)}::uuid`,
    'deleted_at is null',
    reachSql(access, params),
  ];
  for (const c of query.where) where.push(conditionSql(fields, c, params, query.asker));
  return { query, model, fields, params, where: where.join(' and ') };
}

/** One page of records, filtered and sorted by the database. */
export async function list(tx: Scoped, access: Access, request: Query) {
  const { query, model, fields, params, where } = await filtered(tx, access, parse(Query, request));
  const page = pageSql(fields, query.order, query.after, params);
  const { rows } = await tx.query<EntryRow & { cursor: string | null }>(
    `select ${ENTRY}, (${page.sort})::text as cursor from records
     where ${where} and ${page.start} order by ${page.order} limit ${params.add(query.limit + 1)}`,
    params.list,
  );
  const more = rows.length > query.limit;
  const kept = more ? rows.slice(0, query.limit) : rows;
  const last = kept.at(-1);
  return {
    records: kept.map(({ cursor: _, ...e }) => show(access, model.fields, e)),
    next: more && last ? writeCursor(last.cursor, last.id) : null,
  };
}

export async function count(tx: Scoped, access: Access, request: Query): Promise<number> {
  const { params, where } = await filtered(tx, access, parse(Query, request));
  const { rows } = await tx.query<{ n: number }>(
    `select count(*)::int as n from records where ${where}`,
    params.list,
  );
  return rows[0]!.n;
}

/** How many each of these filters would show, by one reading. */
export async function counts(tx: Scoped, access: Access, request: Counts): Promise<number[]> {
  const { query, fields, params, where } = await filtered(tx, access, parse(Counts, request));
  const each = query.of.map((all) => {
    const own = all.map((c) => `(${conditionSql(fields, c, params, query.asker)})`);
    return `count(*) filter (where ${own.join(' and ') || 'true'})::int`;
  });
  const { rows } = await tx.query<{ all: number[] }>(
    `select array[${each.join(', ')}] as all from records where ${where}`,
    params.list,
  );
  return rows[0]!.all;
}

/** For each of these records, which of these conditions it meets, one by one. */
export async function which(
  tx: Scoped,
  access: Access,
  { ids, of, ...asked }: Pick<Query, 'model' | 'asker'> & { ids: string[]; of: Query['where'] },
): Promise<Map<string, boolean[]>> {
  const { query, fields, params, where } = await filtered(
    tx,
    access,
    parse(Counts, { ...asked, of: [of ?? []] }),
  );
  const each = query.of[0]!.map(
    (c) => `coalesce(${conditionSql(fields, c, params, query.asker)}, false)`,
  );
  const { rows } = await tx.query<{ id: string; met: boolean[] }>(
    `select id, array[${each.join(', ')}]::boolean[] as met from records
     where ${where} and id = any(${params.add(ids)}::uuid[])`,
    params.list,
  );
  return new Map(rows.map((r) => [r.id, r.met]));
}

/** Whether this record meets these conditions, read by the same rules as a list. */
export async function matches(
  tx: Scoped,
  access: Access,
  record: string,
  where: Query['where'] = [],
): Promise<boolean> {
  const { model } = await get(tx, access, record);
  const found = await filtered(tx, access, parse(Query, { model, where }));
  const { rowCount } = await tx.query(
    `select 1 from records where id = ${found.params.add(record)}::uuid and ${found.where}`,
    found.params.list,
  );
  return !!rowCount;
}

/** Whether values that are not a record meet these conditions, read by the same rules as a list. */
export async function holdsOn(
  tx: Scoped,
  fields: Field[],
  values: Values,
  where: Condition[],
): Promise<boolean> {
  if (!where.length) return true;
  const params = new Params();
  const given = params.add(JSON.stringify(values));
  const all = where.map((c) => `(${conditionSql(fields, parse(Condition, c), params)})`);
  const { rowCount } = await tx.query(
    `select 1 from (select ${given}::jsonb as values) given where ${all.join(' and ')}`,
    params.list,
  );
  return !!rowCount;
}

/** Counts, adds up and shares out, by the database: exact, and through the same door as `list`. */
export async function summary(
  tx: Scoped,
  access: Access,
  request: Summary,
): Promise<SummaryResult> {
  const { query, model, fields, params, where } = await filtered(
    tx,
    access,
    parse(Summary, request),
  );
  const { value, apart } = measureSql(fields, query.measure, params);
  const measured = `count(*)::int as count, ${value} as value`;
  const totals = await tx.query<Omit<Group, 'keys'> & { apart: number }>(
    `select ${measured}, ${apart} as apart from records where ${where}`,
    params.list,
  );
  const { apart: left, ...total } = totals.rows[0]!;
  if (!query.parts.length) return { total, apart: left, groups: [], more: false };
  const parts = query.parts.map((p, i) => partSql(fields, p, `p${i}`, params));
  const by = parts.map((_, i) => i + 1).join(', ');
  const { rows } = await tx.query<{ [key: `k${number}`]: string | null } & Omit<Group, 'keys'>>(
    `select ${parts.map((p, i) => `${p.key} as k${i}`).join(', ')}, ${measured}
     from records ${parts.map((p) => p.from).join(' ')} where ${where}
     group by ${by} order by ${by} limit ${GROUPS + 1}`,
    params.list,
  );
  const groups = rows.slice(0, GROUPS).map((r) => ({
    keys: parts.map((_, i) => r[`k${i}`] ?? null),
    count: r.count,
    value: r.value,
  }));
  // Choices keep the order they were given; what holds nothing comes last.
  const ranks = query.parts.map(({ by }) => {
    const f = model.fields.find((f) => f.key === by);
    return f?.kind === 'choice' ? new Map(f.options.map((o, i) => [o, i])) : undefined;
  });
  const place = (g: Group, i: number) =>
    g.keys[i] === null ? Infinity : (ranks[i]?.get(g.keys[i]!) ?? 0);
  groups.sort((a, b) => {
    for (const i of parts.keys()) {
      const [x, y] = [place(a, i), place(b, i)];
      if (x !== y) return x - y;
    }
    return 0;
  });
  return { total, apart: left, groups, more: rows.length > GROUPS };
}

/** Records that hold a text in something this access sees. Best first: the name begins with it. */
export async function search(tx: Scoped, access: Access, text: string, limit = 20) {
  const asked = parse(z.string().trim().min(1).max(200), text);
  const seen = await models(tx, access);
  const keys = Object.fromEntries(seen.map((m) => [m.id, m.fields.map((f) => f.key)]));
  const params = new Params();
  params.list.push(
    Object.keys(keys),
    JSON.stringify(keys),
    asked,
    Math.min(Math.max(limit, 1), 100),
  );
  const { rows } = await tx.query<{ id: string; model: string; title: string }>(
    `select id, model_id as model, title from records r
     where deleted_at is null and model_id = any($1::uuid[]) and ${reachSql(access, params, 'r.')}
       and exists (
       select 1 from jsonb_each(r.values) v
       where $2::jsonb -> r.model_id::text ? v.key
         and position(kete_fold($3) in kete_fold(case jsonb_typeof(v.value)
           when 'string' then v.value #>> '{}'
           -- Its words, not the names of its columns.
           when 'array' then jsonb_path_query_array(v.value, '$.**?(@.type() == "string")')::text
           else v.value::text end)) > 0)
     order by position(kete_fold($3) in kete_fold(title)) <> 1, updated_at desc, id limit $4`,
    params.list,
  );
  return rows;
}

/** Newest first. What someone may not see is left out of the story. */
export async function history(
  tx: Scoped,
  access: Access,
  {
    record,
    state,
    before,
    limit = 50,
  }: { record?: string; state?: ChangeState; before?: string; limit?: number } = {},
): Promise<{ changes: Change[]; next: string | null }> {
  const size = Math.min(Math.max(limit, 1), 200);
  const params = new Params();
  const where = ['true'];
  if (record)
    where.push(`effects @> ${params.add(JSON.stringify([{ on: 'record', id: record }]))}::jsonb`);
  if (state) where.push(`state = ${params.add(state)}`);
  if (before) where.push(`position < ${params.add(parse(z.string().regex(/^\d{1,18}$/), before))}`);
  const { rows } = await tx.query<ChangeRow>(
    `select ${CHANGE} from changes where ${where.join(' and ')}
     order by position desc limit ${params.add(size)}`,
    params.list,
  );
  const far = await outOfReach(tx, access, rows);
  return {
    changes: rows.map((c) => view(c, access, far)).filter((c) => c !== null),
    next: rows.length === size ? rows.at(-1)!.position : null,
  };
}

/** A moment to the microsecond, and what happened then: two things may share the moment. */
export const Mark = z.object({ at: z.string().max(40), id: z.string().max(80) });
export type Mark = z.infer<typeof Mark>;

/**
 * What was done, newest first, to stand beside what comes from elsewhere. `last`: where this reading
 * stopped, when there may be more.
 */
export async function past(
  tx: Scoped,
  access: Access,
  {
    before,
    since,
    until,
    kind,
    who,
    limit = 50,
  }: {
    before?: Mark | undefined;
    since?: Date | undefined;
    until?: Date | undefined;
    kind?: Actor['kind'] | undefined;
    who?: string | undefined;
    limit?: number;
  } = {},
): Promise<{ changes: (Change & { mark: Mark })[]; last: Mark | null }> {
  const params = new Params();
  const done = 'coalesce(decided_at, at)';
  const where = [`state in ('applied', 'undone')`];
  if (before)
    where.push(
      `(${done}, id) < (${params.add(before.at)}::timestamptz, ${params.add(before.id)}::uuid)`,
    );
  if (since) where.push(`${done} >= ${params.add(since)}`);
  if (until) where.push(`${done} < ${params.add(until)}`);
  if (kind) where.push(`actor ->> 'kind' = ${params.add(kind)}`);
  if (who) where.push(`actor ->> 'id' = ${params.add(who)}`);
  const { rows } = await tx.query<ChangeRow & { mark: string }>(
    `select ${CHANGE}, to_char(${done} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as mark from changes where ${where.join(' and ')}
     order by ${done} desc, id desc limit ${params.add(limit)}`,
    params.list,
  );
  const far = await outOfReach(tx, access, rows);
  const end = rows.length === limit ? rows.at(-1)! : null;
  return {
    changes: rows.flatMap(({ mark: at, ...row }) => {
      const seen = view(row, access, far);
      return seen ? [{ ...seen, mark: { at, id: row.id } }] : [];
    }),
    last: end && { at: end.mark, id: end.id },
  };
}

const Shape = z.object({ fields: ModelFields, rules: Rules.default([]) });

/** What the real records say of rules and unique fields before anyone keeps them. Writes nothing. */
export async function tryRules(
  tx: Scoped,
  access: Access,
  id: string,
  shape: z.input<typeof Shape>,
): Promise<{ rules: Record<string, Breaches>; unique: Record<string, Breaches> }> {
  // It names records that break them: only who shapes the models is told.
  if (access.level !== 'manage') throw new KeteError('not_allowed', 403);
  const model = await lockModel(tx, access, parse(z.uuid(), id), false);
  const { fields, rules } = parse(Shape, shape);
  const seen = new Set(seenFields(access, model.id, model.fields).map((f) => f.key));
  checkRules(fields, rules);
  const said = { rules: {} as Record<string, Breaches>, unique: {} as Record<string, Breaches> };
  for (const rule of rules) said.rules[rule.key] = await breaches(tx, model.id, fields, rule);
  for (const f of fields)
    if (isUnique(f) && seen.has(f.key)) said.unique[f.key] = await doubles(tx, model.id, f);
  return said;
}
