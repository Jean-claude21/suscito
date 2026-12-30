// Fields added up from the records that lead here. Kept with the record, and right as soon as a change
// is written: reading, filtering and sorting have nothing more to know.
import { isDeepStrictEqual } from 'node:util';
import { KeteError, type Scoped } from '@kete/core';
import { type Access, sees } from './access.ts';
import { type Field, type Gather, linksIn, type StoredField } from './fields.ts';
import { derived, readsOf, sharesIn } from './form.ts';
import type { ModelRow } from './model.ts';
import type { Effect, RecordState, Sources } from './ops.ts';
import { conditionSql, expression, Params } from './query.ts';
import type { Values } from './values.ts';

type Models = Map<string, ModelRow>;
type Term = Gather[number];
type OfRecord = Effect & { on: 'record' };
type Gathered = Extract<Field, { kind: 'number' | 'money' }>;

/** Further than this, one no longer follows what depends on what. */
const FAR = 6;
/** Records brought up to date at once when a whole table is. */
const MANY = 500;

export const gatherOf = (f: Field): Gather | undefined =>
  'calc' in f && f.calc && 'gather' in f.calc ? f.calc.gather : undefined;
const gathered = (fields: StoredField[] = []) =>
  fields.filter((f): f is Gathered & StoredField => !f.archived && !!gatherOf(f));

/** What is gathered, and all that is worked out from it. */
export function followers(stored: StoredField[]): string[] {
  const fields = stored.filter((f) => !f.archived);
  const found = new Set(gathered(fields).map((f) => f.key));
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const f of fields) {
      if ([...readsOf(f), ...sharesIn(f)].some((key) => found.has(key))) found.add(f.key);
    }
  }
  return [...found];
}
/** A change without what follows from others: what someone did, and nothing else. */
const unfollowed = (models: Models, effects: Effect[]): Effect[] =>
  effects.map((e) => {
    if (e.on === 'model') return e;
    const keys = followers(models.get(e.model)?.fields ?? []);
    if (!keys.length) return e;
    const cut = (s: OfRecord['after']) =>
      s && {
        ...s,
        values: Object.fromEntries(Object.entries(s.values).filter(([k]) => !keys.includes(k))),
      };
    return { ...e, before: cut(e.before), after: cut(e.after) };
  });

const plain = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
/** Whether two effects say the same, what follows from other records aside. */
export const sameButFollowed = (models: Models, a: Effect, b: Effect): boolean =>
  isDeepStrictEqual(plain(unfollowed(models, [a])), plain(unfollowed(models, [b])));

/** What a record was, with what other records say of it today. */
export function putBack(
  model: ModelRow | undefined,
  before: RecordState,
  now: RecordState | null,
): RecordState {
  const keys = gathered(model?.fields).map((f) => f.key);
  if (!now || !keys.length) return before;
  const values = { ...before.values };
  for (const key of keys)
    if (now.values[key] === undefined) delete values[key];
    else values[key] = now.values[key];
  return { ...before, values: derived(model!.fields, values, new Set(keys)) };
}

const wrong = (f: Field) => new KeteError('gather_wrong', 422, { key: f.key, field: f.label });

/** Refuses what leads nowhere, mixes what cannot be added, or ends up reading itself. */
export function checkGathers(
  access: Access,
  models: Models,
  { id, before, after }: Effect & { on: 'model' },
): void {
  const was = JSON.stringify((before?.fields ?? []).flatMap((f) => gatherOf(f) ?? []));
  for (const f of gathered(after?.fields)) {
    const terms = gatherOf(f)!;
    for (const term of terms) {
      const { model, by, lines, of, where } = term;
      // As it was: whoever shapes the rest may not even see that table.
      if (was.includes(JSON.stringify(term))) continue;
      const from = models.get(model);
      if (!from || !sees(access, model)) throw wrong(f);
      const live = from.fields.filter((x) => !x.archived);
      const list = lines === undefined ? undefined : live.find((x) => x.key === lines);
      if (lines !== undefined && list?.kind !== 'lines') throw wrong(f);
      const among = list?.kind === 'lines' ? list.columns : live;
      const link = among.find((x) => x.key === by);
      if (link?.kind !== 'link' || link.model !== id) throw wrong(f);
      if ('multiple' in link && link.multiple) throw wrong(f);
      const what = of === undefined ? undefined : among.find((x) => x.key === of);
      if (of === undefined ? f.kind !== 'number' : what?.kind !== f.kind) throw wrong(f);
      if (what?.kind === 'money' && f.kind === 'money' && what.currency !== f.currency)
        throw wrong(f);
      for (const c of where) {
        // What it is today, or who asks, changes with nothing written: it would never be right.
        const said = [c.value ?? []].flat();
        const kind = live.find((x) => x.key === c.field)?.kind;
        if (kind === 'date' && said.some((v) => !/^\d{4}(-\d\d){0,2}/.test(String(v))))
          throw wrong(f);
        if (kind === 'who' && said.includes('me')) throw wrong(f);
        conditionSql(live, c, new Params());
      }
    }
  }
  checkCircles(models, id, after?.fields ?? []);
}

/** From field to field, through as many tables as there are. */
function checkCircles(models: Models, model: string, fields: StoredField[]): void {
  const reads = (at: string, key: string): [string, string][] => {
    const f = models.get(at)?.fields.find((x) => x.key === key && !x.archived);
    if (!f) return [];
    return [
      ...[...readsOf(f), ...sharesIn(f)].map((k): [string, string] => [at, k]),
      ...(gatherOf(f) ?? []).flatMap((t) =>
        [t.lines ?? t.by, ...(t.lines ? [] : [t.of ?? t.by]), ...t.where.map((c) => c.field)].map(
          (k): [string, string] => [t.model, k],
        ),
      ),
    ];
  };
  for (const f of gathered(fields)) {
    const seen = new Set<string>();
    const walk = (at: string, key: string): boolean =>
      reads(at, key).some(([m, k]) => {
        if (m === model && k === f.key) return true;
        const id = `${m} ${k}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return walk(m, k);
      });
    if (walk(model, f.key)) throw wrong(f);
  }
}

/** The tables these fields are added up from. */
export const gathersFrom = (fields: StoredField[]) =>
  gathered(fields).flatMap((f) => gatherOf(f)!.map((t) => t.model));
/** A table others link to, or add up, cannot go away alone. */
export const leadsTo = (fields: StoredField[], model: string) =>
  linksIn(fields).some((l) => l.model === model) || gathersFrom(fields).includes(model);

/** Whom these values count for, by one term. */
const towards = (term: Term, values: Values | undefined): string[] => {
  if (!values) return [];
  const from = term.lines === undefined ? [values] : ((values[term.lines] ?? []) as Values[]);
  return [from]
    .flat()
    .flatMap((v) => (typeof v[term.by] === 'string' ? [v[term.by] as string] : []));
};
/** All that a term reads of a record. */
const readBy = (term: Term, values: Values | undefined) =>
  [term.lines ?? term.by, term.of ?? '', ...term.where.map((c) => c.field)].map((k) => values?.[k]);

/**
 * Brings up to date what these changes count for, and what follows from it in turn. What it writes on
 * records already in the change joins it; the rest is returned: nobody did it, it follows.
 */
export async function follow(tx: Scoped, models: Models, effects: Effect[]): Promise<Effect[]> {
  const to = [...models.values()].flatMap((m) => {
    const own = gathered(m.fields);
    return own.length ? [{ model: m, terms: own.flatMap((f) => gatherOf(f)!) }] : [];
  });
  if (!to.length) return [];
  const last = new Map<string, OfRecord>();
  for (const e of effects) if (e.on === 'record') last.set(e.id, e);
  const followed = new Map<string, OfRecord>();
  let due = new Map<string, Set<string>>();
  const add = (model: string, ids: string[]) => {
    const set = due.get(model) ?? due.set(model, new Set()).get(model)!;
    for (const id of ids) set.add(id);
  };
  const look = (e: OfRecord) => {
    for (const { model, terms } of to)
      for (const term of terms) {
        if (term.model !== e.model) continue;
        const [before, after] = [e.before?.values, e.after?.values];
        if (before && after && isDeepStrictEqual(readBy(term, before), readBy(term, after)))
          continue;
        add(model.id, [...towards(term, before), ...towards(term, after)]);
      }
  };
  for (const e of effects) {
    if (e.on === 'record') {
      look(e);
      // New, or back: nothing was added up for it yet.
      if (!e.before && e.after && to.some((t) => t.model.id === e.model)) add(e.model, [e.id]);
    } else if (e.after && !isDeepStrictEqual(shapeOf(e.before?.fields), shapeOf(e.after.fields)))
      add(e.id, await everyone(tx, e.id));
  }
  for (let turn = 0; due.size && turn < FAR; turn++) {
    const now = due;
    due = new Map();
    for (const [id, records] of [...now].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const model = models.get(id);
      if (!model) continue;
      const ids = [...records].sort();
      for (let i = 0; i < ids.length; i += MANY)
        for (const e of await bring(tx, models, model, ids.slice(i, i + MANY))) {
          look(e);
          const known = last.get(e.id) ?? followed.get(e.id);
          if (known) known.after = e.after;
          else followed.set(e.id, e);
        }
    }
  }
  return [...followed.values()];
}
const shapeOf = (fields: StoredField[] = []) => gathered(fields).map((f) => [f.key, f.calc]);
const everyone = async (tx: Scoped, model: string) =>
  (
    await tx.query<{ id: string }>(
      'select id from records where model_id = $1 and deleted_at is null',
      [model],
    )
  ).rows.map((r) => r.id);

/** These records of one table, as they are now. */
async function bring(
  tx: Scoped,
  models: Models,
  model: ModelRow,
  ids: string[],
): Promise<OfRecord[]> {
  // Held first: two payments written at once are both counted by the last one.
  const { rows } = await tx.query<{ id: string; values: Values; sources: Sources }>(
    `select id, values, sources from records
     where id = any($1::uuid[]) and model_id = $2 and deleted_at is null order by id for update`,
    [ids, model.id],
  );
  if (!rows.length) return [];
  const fields = gathered(model.fields);
  const sums = new Map<string, Map<string, string>>();
  for (const f of fields)
    sums.set(
      f.key,
      await added(
        tx,
        models,
        f,
        rows.map((r) => r.id),
      ),
    );
  const keys = new Set(fields.map((f) => f.key));
  const moved: OfRecord[] = [];
  for (const { id, values, sources } of rows) {
    const given: Values = { ...values };
    for (const f of fields) {
      const sum = sums.get(f.key)!.get(id) ?? (f.kind === 'money' ? '0.00' : '0');
      given[f.key] = f.kind === 'money' ? { amount: sum, currency: f.currency } : Number(sum);
    }
    const changed = [...keys].filter((k) => !isDeepStrictEqual(values[k], given[k]));
    if (!changed.length) continue;
    // Only what reads them moves with them, on a settled record as on any other.
    const next = derived(model.fields, given, new Set(changed));
    await tx.query('update records set values = $2, updated_at = now() where id = $1', [
      id,
      JSON.stringify(next),
    ]);
    moved.push({
      on: 'record',
      id,
      model: model.id,
      before: { values, sources },
      after: { values: next, sources },
    });
  }
  return moved;
}

/** What one field comes to, for each of these. Exact, as text. */
async function added(
  tx: Scoped,
  models: Models,
  f: Gathered,
  ids: string[],
): Promise<Map<string, string>> {
  const params = new Params();
  const them = `${params.add(ids)}::text[]`;
  const parts = gatherOf(f)!.flatMap((term) => {
    const from = models.get(term.model);
    // One left behind still reads: its values are there.
    const fields = (from?.fields ?? []) as Field[];
    const list = term.lines ? fields.find((x) => x.key === term.lines) : undefined;
    const among = (list?.kind === 'lines' ? list.columns : fields) as Field[];
    const what = among.find((x) => x.key === term.of);
    if (!from || (term.of !== undefined && !what)) return [];
    const by = `values ->> ${params.add(term.by)}::text`;
    const same =
      f.kind === 'money' && term.of !== undefined
        ? ` and values -> ${params.add(term.of)}::text ->> 'currency' = ${params.add(f.currency)}::text`
        : '';
    const amount = what ? `coalesce(${expression(what, params)}, 0)` : '1';
    const where = [
      `model_id = ${params.add(term.model)}::uuid`,
      'deleted_at is null',
      ...term.where.map((c) => `(${conditionSql(fields, c, params)})`),
    ].join(' and ');
    const rows = term.lines
      ? `(select line as values from records r, jsonb_array_elements(coalesce(r.values -> ${params.add(term.lines)}::text, '[]')) line
          where r.id in (select id from records where ${where})) l`
      : `(select values from records where ${where}) l`;
    return [
      `select ${by} as id, ${term.way === 'less' ? '-' : ''}${amount} as n from ${rows}
       where ${by} = any(${them})${same}`,
    ];
  });
  if (!parts.length) return new Map();
  const { rows } = await tx.query<{ id: string; n: string }>(
    `select id, ${f.kind === 'money' ? 'round(sum(n), 2)' : 'round(sum(n), 6)'}::text as n
     from (${parts.join(' union all ')}) terms group by id`,
    params.list,
  );
  return new Map(rows.map((r) => [r.id, r.n]));
}
