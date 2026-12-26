import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { type Actor, ActorSchema, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { type Access, hiddenKeys, requireWrite, seenFields, sees, without } from './access.ts';
import { applyValues, fieldsProblem, type StoredField, TITLE, type Values } from './fields.ts';
import {
  type Effect,
  type ModelState,
  Op,
  type OpInput,
  type RecordState,
  type Sources,
} from './ops.ts';
import {
  conditionSql,
  measureSql,
  pageSql,
  Params,
  partSql,
  Query,
  Summary,
  writeCursor,
} from './query.ts';

export interface Model extends ModelState {
  id: string;
  version: number;
}
export interface Entry extends RecordState {
  id: string;
  model: string;
  title: string;
  version: number;
  created: Date;
  updated: Date;
}
export type ChangeState = 'proposed' | 'applied' | 'refused' | 'undone';
export interface Change {
  id: string;
  at: Date;
  state: ChangeState;
  actor: Actor;
  via: string;
  reason: string;
  effects: Effect[];
  decidedBy: Actor | null;
  undoneBy: Actor | null;
}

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

const WriteInput = z.object({
  actor: ActorSchema,
  /** The door it came through, such as `app`, `mcp` or `import`. */
  via: z.string().min(1).max(40),
  reason: z.string().max(400).default(''),
  once: z.string().min(1).max(200).optional(),
  /** Wait for a person even when the access would allow writing now. */
  propose: z.boolean().default(false),
  ops: z.array(Op).min(1).max(200),
});
export interface WriteRequest {
  actor: Actor;
  via: string;
  reason?: string;
  once?: string;
  propose?: boolean;
  ops: OpInput[];
}

type ModelRow = Model & { deleted: boolean };
type EntryRow = Entry & { deleted: boolean };
type ChangeRow = Change & { ops: Op[]; position: string };

const MODEL = `id, name, description, fields, version, deleted_at is not null as deleted`;
const ENTRY = `id, model_id as model, title, values, sources, version, created_at as created,
  updated_at as updated, deleted_at is not null as deleted`;
const CHANGE = `id, position, at, state, actor, via, reason, ops, effects,
  decided_by as "decidedBy", undone_by as "undoneBy"`;

const modelState = (m: Model): ModelState => ({
  name: m.name,
  description: m.description,
  fields: m.fields,
});
const recordState = (e: Entry): RecordState => ({ values: e.values, sources: e.sources });

export interface BaseOptions {
  /**
   * Told of every change applied or undone, inside its transaction: what it writes stands or falls
   * with the change.
   */
  onChange?: (tx: Scoped, change: Change) => Promise<void>;
  /**
   * Hears of the files, people and agents newly named by records, and returns those that do not exist
   * for who writes. Without it, there are none.
   */
  outside?: (tx: Scoped, named: Named[]) => Promise<Named[]>;
}

/** Every method runs inside a space (`inSpace`) and obeys the access it is given. */
export function createBase({ onChange, outside }: BaseOptions = {}) {
  const lockModel = async (tx: Scoped, access: Access, id: string, hold = true) => {
    const { rows } = await tx.query<ModelRow>(
      `select ${MODEL} from models where id = $1 ${hold ? 'for update' : ''}`,
      [id],
    );
    const model = rows[0];
    if (!model || model.deleted || !sees(access, id)) throw new KeteError('model_unknown', 404);
    return model;
  };
  const lockEntry = async (tx: Scoped, access: Access, id: string) => {
    const { rows } = await tx.query<EntryRow>(
      `select ${ENTRY} from records where id = $1 for update`,
      [id],
    );
    const entry = rows[0];
    if (!entry || entry.deleted || !sees(access, entry.model))
      throw new KeteError('record_unknown', 404);
    return entry;
  };
  const upToDate = (version: number, expected: number | undefined) => {
    if (expected !== undefined && expected !== version)
      throw new KeteError('changed_since', 409, { version });
  };

  /** Applies one operation. Returns its effect, and whether a person must decide of it. */
  async function apply(
    tx: Scoped,
    access: Access,
    actor: Actor,
    op: Op,
  ): Promise<{ effect: Effect | null; ask: boolean }> {
    if (op.kind.startsWith('model.')) {
      if (access.level === 'read') throw new KeteError('not_allowed', 403);
    }
    // Shaping the models is for whoever manages them; others may only suggest it.
    const shaping = access.level !== 'manage';
    switch (op.kind) {
      case 'model.create': {
        await tx.query(
          `insert into models (id, space_id, name, description, fields) values ($1, kete_space(), $2, $3, $4)`,
          [op.id, op.name, op.description, JSON.stringify(op.fields)],
        );
        const after = { name: op.name, description: op.description, fields: op.fields };
        return { effect: { on: 'model', id: op.id!, before: null, after }, ask: shaping };
      }
      case 'model.update': {
        const model = await lockModel(tx, access, op.model);
        upToDate(model.version, op.expect);
        let fields: StoredField[] = model.fields;
        if (op.fields) {
          const bad = fieldsProblem(model.fields, op.fields);
          if (bad) throw new KeteError('field_kind_fixed', 409, bad);
          const hidden = hiddenKeys(access, model.id);
          const taken = op.fields.find((f) => hidden.includes(f.key));
          if (taken) throw new KeteError('key_taken', 409, { key: taken.key });
          const kept = model.fields
            .filter((f) => !op.fields!.some((n) => n.key === f.key))
            // What someone cannot see is left as it is, never dropped by their edit.
            .map((f) => (hidden.includes(f.key) ? f : { ...f, archived: true as const }));
          fields = [...op.fields, ...kept];
        }
        const after = {
          name: op.name ?? model.name,
          description: op.description ?? model.description,
          fields,
        };
        const before = modelState(model);
        if (isDeepStrictEqual(before, after)) return { effect: null, ask: false };
        await saveModel(tx, model.id, after);
        return { effect: { on: 'model', id: model.id, before, after }, ask: shaping };
      }
      case 'model.delete': {
        const model = await lockModel(tx, access, op.model);
        const used = await tx.query(
          'select 1 from records where model_id = $1 and deleted_at is null limit 1',
          [model.id],
        );
        if (used.rowCount) throw new KeteError('model_in_use', 409);
        const others = await tx.query<{ fields: StoredField[] }>(
          'select fields from models where deleted_at is null and id <> $1',
          [model.id],
        );
        if (
          others.rows.some((o) =>
            o.fields.some((f) => !f.archived && f.kind === 'link' && f.model === model.id),
          )
        )
          throw new KeteError('model_linked', 409);
        await saveModel(tx, model.id, null);
        return {
          effect: { on: 'model', id: model.id, before: modelState(model), after: null },
          ask: shaping,
        };
      }
      case 'record.create': {
        requireWrite(access, op.model);
        // Shared: many records may be made at once, but not while the model goes away.
        await tx.query('select 1 from models where id = $1 for share', [op.model]);
        const model = await lockModel(tx, access, op.model, false);
        const fields = seenFields(access, model.id, model.fields);
        const { values, problems } = applyValues(fields, {}, op.values, true);
        if (problems.length) throw new KeteError('bad_values', 422, { problems });
        const after = { values, sources: sourcesOf(actor, {}, op.values, values, op.sources) };
        await tx.query(
          `insert into records (id, space_id, model_id, title, values, sources)
           values ($1, kete_space(), $2, $3, $4, $5)`,
          [op.id, model.id, values[TITLE], JSON.stringify(values), JSON.stringify(after.sources)],
        );
        return {
          effect: { on: 'record', id: op.id!, model: model.id, before: null, after },
          ask: false,
        };
      }
      case 'record.update':
      case 'record.confirm':
      case 'record.delete': {
        const entry = await lockEntry(tx, access, op.record);
        requireWrite(access, entry.model);
        const before = recordState(entry);
        const effect = (after: RecordState | null): Effect => ({
          on: 'record',
          id: entry.id,
          model: entry.model,
          before,
          after,
        });
        if (op.kind === 'record.delete') {
          await saveEntry(tx, entry.id, null);
          // An agent never makes something disappear on its own.
          return { effect: effect(null), ask: actor.kind === 'agent' };
        }
        const model = await lockModel(tx, access, entry.model, false);
        const fields = seenFields(access, model.id, model.fields);
        if (op.kind === 'record.confirm') {
          if (actor.kind !== 'person') throw new KeteError('person_needed', 403);
          const sources = { ...entry.sources };
          for (const key of op.keys) {
            if (!fields.some((f) => f.key === key))
              throw new KeteError('bad_values', 422, {
                problems: [{ code: 'unknown_field', key }],
              });
            const source = sources[key];
            if (source && source.how !== 'said') sources[key] = { ...source, how: 'confirmed' };
          }
          const after = { values: entry.values, sources };
          if (isDeepStrictEqual(before, after)) return { effect: null, ask: false };
          await saveEntry(tx, entry.id, after);
          return { effect: effect(after), ask: false };
        }
        upToDate(entry.version, op.expect);
        const { values, problems } = applyValues(fields, entry.values, op.values);
        if (problems.length) throw new KeteError('bad_values', 422, { problems });
        const moved = Object.keys(op.values).filter(
          (key) => !isDeepStrictEqual(entry.values[key], values[key]),
        );
        // Saying again what is already known changes nothing, not even where it came from.
        if (!moved.length) return { effect: null, ask: false };
        const patch = Object.fromEntries(moved.map((key) => [key, op.values[key]]));
        const after = {
          values,
          sources: sourcesOf(actor, entry.sources, patch, values, op.sources),
        };
        await saveEntry(tx, entry.id, after);
        // What a person said or checked is not replaced behind their back.
        const theirs = moved.some((key) =>
          ['said', 'confirmed'].includes(entry.sources[key]?.how ?? ''),
        );
        return { effect: effect(after), ask: actor.kind === 'agent' && theirs };
      }
    }
  }

  /** Links lead to live things of the right model, checked once everything is written. */
  async function checkLinks(tx: Scoped, access: Access, effects: Effect[]) {
    const { rows } = await tx.query<ModelRow>(
      `select ${MODEL} from models where deleted_at is null`,
    );
    const models = new Map(rows.map((m) => [m.id, m]));
    const wanted: { id: string; model: string; key: string }[] = [];
    const named: Named[] = [];
    for (const e of effects) {
      if (!e.after) continue;
      if (e.on === 'model') {
        for (const f of e.after.fields)
          if (!f.archived && f.kind === 'link' && !(models.has(f.model) && sees(access, f.model)))
            throw new KeteError('link_unknown', 422, { key: f.key });
        continue;
      }
      for (const f of models.get(e.model)?.fields ?? []) {
        const now = e.after.values[f.key];
        if (now === undefined || isDeepStrictEqual(now, e.before?.values[f.key])) continue;
        if (f.kind === 'link')
          for (const id of [now].flat() as string[])
            wanted.push({ id, model: f.model, key: f.key });
        if (f.kind === 'file' || f.kind === 'who') {
          const before = [e.before?.values[f.key] ?? []].flat() as string[];
          for (const id of [now].flat() as string[])
            // Who was there and left stays written: only what is new is checked.
            if (!before.includes(id))
              named.push({
                kind: f.kind,
                id,
                record: e.id,
                key: f.key,
                ...(f.kind === 'file' && f.pictures && { pictures: true }),
              });
        }
      }
    }
    if (named.length) {
      const unknown = outside ? await outside(tx, named) : named;
      if (unknown[0])
        throw new KeteError(`${unknown[0].kind}_unknown`, 422, { key: unknown[0].key });
    }
    if (!wanted.length) return;
    const found = await tx.query<{ id: string; model: string }>(
      `select id, model_id as model from records where id = any($1::uuid[]) and deleted_at is null`,
      [wanted.map((w) => w.id)],
    );
    const live = new Map(found.rows.map((r) => [r.id, r.model]));
    for (const w of wanted)
      if (live.get(w.id) !== w.model || !sees(access, w.model))
        throw new KeteError('link_unknown', 422, { key: w.key });
  }

  async function run(tx: Scoped, access: Access, actor: Actor, ops: Op[]) {
    const effects: Effect[] = [];
    let ask = false;
    for (const op of ops) {
      const done = await apply(tx, access, actor, op).catch(named);
      if (done.effect) effects.push(done.effect);
      ask ||= done.ask;
    }
    await checkLinks(tx, access, effects);
    return { effects, ask };
  }

  /**
   * The one way in. Everything passes or nothing does. With a `propose` access, or when a person
   * must decide, nothing is written: the change waits, with what it would do.
   */
  async function write(tx: Scoped, access: Access, request: WriteRequest): Promise<Change> {
    const input = parse(WriteInput, request);
    if (input.once) {
      await tx.query(
        'select pg_advisory_xact_lock(hashtextextended($1 || kete_space()::text, 0))',
        [input.once],
      );
      const before = await tx.query<ChangeRow>(`select ${CHANGE} from changes where once = $1`, [
        input.once,
      ]);
      if (before.rows[0]) return view(before.rows[0], access)!;
    }
    // Ids are chosen now: a proposal shown today is the one applied tomorrow.
    const ops = input.ops.map((op) =>
      op.kind === 'model.create' || op.kind === 'record.create'
        ? { ...op, id: op.id ?? randomUUID() }
        : op,
    );
    await tx.query('savepoint attempt');
    const { effects, ask } = await run(tx, access, input.actor, ops);
    const waits = (ask || input.propose || access.level === 'propose') && effects.length > 0;
    await tx.query(waits ? 'rollback to savepoint attempt' : 'release savepoint attempt');
    const { rows } = await tx.query<ChangeRow>(
      `insert into changes (space_id, state, actor, via, reason, once, ops, effects)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7) returning ${CHANGE}`,
      [
        waits ? 'proposed' : 'applied',
        JSON.stringify(input.actor),
        input.via,
        input.reason,
        input.once ?? null,
        JSON.stringify(ops),
        JSON.stringify(effects),
      ],
    );
    const change = rows[0]!;
    if (!waits && effects.length) await onChange?.(tx, change);
    return view(change, access) ?? { ...publicPart(change), effects: [] };
  }

  const lockChange = async (tx: Scoped, access: Access, id: string) => {
    const { rows } = await tx.query<ChangeRow>(
      `select ${CHANGE} from changes where id = $1 for update`,
      [id],
    );
    const change = rows[0];
    if (!change || !view(change, access)) throw new KeteError('change_unknown', 404);
    // Deciding or undoing covers the whole change: nobody does it blind.
    for (const e of change.effects) {
      if (e.on === 'model') {
        if (access.level !== 'manage') throw new KeteError('not_allowed', 403);
        continue;
      }
      requireWrite(access, e.model);
      const hidden = hiddenKeys(access, e.model);
      if (hidden.some((key) => !isDeepStrictEqual(e.before?.values[key], e.after?.values[key])))
        throw new KeteError('not_allowed', 403);
    }
    if (access.level === 'propose' || access.level === 'read')
      throw new KeteError('not_allowed', 403);
    return change;
  };

  /** A person accepts or refuses a proposal. It is applied as it stands now, or not at all. */
  async function decide(
    tx: Scoped,
    access: Access,
    id: string,
    { by, accept }: { by: Actor; accept: boolean },
  ): Promise<Change> {
    if (by.kind !== 'person') throw new KeteError('person_needed', 403);
    const change = await lockChange(tx, access, id);
    if (change.state !== 'proposed') throw new KeteError('already_decided', 409);
    let effects = change.effects;
    if (accept) {
      await tx.query('savepoint attempt');
      ({ effects } = await run(tx, access, change.actor, change.ops));
      // The person accepted what they were shown. Anything else must be proposed again.
      if (!isDeepStrictEqual(plain(effects), plain(change.effects)))
        throw new KeteError('changed_since', 409);
    }
    const { rows } = await tx.query<ChangeRow>(
      `update changes set state = $2, decided_by = $3, decided_at = now()
       where id = $1 returning ${CHANGE}`,
      [id, accept ? 'applied' : 'refused', JSON.stringify(by)],
    );
    if (accept) await onChange?.(tx, rows[0]!);
    return view(rows[0]!, access)!;
  }

  /** Puts back what a change found. Refused when something was written since on the same things. */
  async function undo(tx: Scoped, access: Access, id: string, by: Actor): Promise<Change> {
    const change = await lockChange(tx, access, id);
    if (change.state !== 'applied') throw new KeteError('not_applied', 409);
    for (const e of [...change.effects].reverse()) {
      if (e.on === 'model') {
        const { rows } = await tx.query<ModelRow>(
          `select ${MODEL} from models where id = $1 for update`,
          [e.id],
        );
        const now = rows[0]!.deleted ? null : modelState(rows[0]!);
        if (!isDeepStrictEqual(now, e.after)) throw new KeteError('changed_since', 409);
        if (!e.before) {
          const used = await tx.query(
            'select 1 from records where model_id = $1 and deleted_at is null limit 1',
            [e.id],
          );
          if (used.rowCount) throw new KeteError('model_in_use', 409);
        }
        await saveModel(tx, e.id, e.before).catch(named);
      } else {
        const { rows } = await tx.query<EntryRow & { orphan: boolean }>(
          `select ${ENTRY}, (select m.deleted_at is not null from models m where m.id = model_id) as orphan
           from records where id = $1 for update`,
          [e.id],
        );
        const now = rows[0]!.deleted ? null : recordState(rows[0]!);
        if (!isDeepStrictEqual(now, e.after) || (e.before && rows[0]!.orphan))
          throw new KeteError('changed_since', 409);
        await saveEntry(tx, e.id, e.before);
      }
    }
    const { rows } = await tx.query<ChangeRow>(
      `update changes set state = 'undone', undone_by = $2, undone_at = now()
       where id = $1 returning ${CHANGE}`,
      [id, JSON.stringify(by)],
    );
    await onChange?.(tx, rows[0]!);
    return view(rows[0]!, access)!;
  }

  async function models(tx: Scoped, access: Access): Promise<Model[]> {
    const { rows } = await tx.query<ModelRow>(
      `select ${MODEL} from models where deleted_at is null order by created_at, id`,
    );
    return rows
      .filter((m) => sees(access, m.id))
      .map(({ deleted: _, ...m }) => ({ ...m, fields: seenFields(access, m.id, m.fields) }));
  }

  const show = (access: Access, fields: StoredField[], { deleted: _, ...e }: EntryRow): Entry => {
    const keys = new Set(seenFields(access, e.model, fields).map((f) => f.key));
    const gone = [...Object.keys(e.values), ...Object.keys(e.sources)].filter((k) => !keys.has(k));
    return { ...e, values: without(e.values, gone), sources: without(e.sources, gone) };
  };

  async function get(tx: Scoped, access: Access, id: string): Promise<Entry> {
    const { rows } = await tx.query<EntryRow & { fields: StoredField[] }>(
      `select r.*, m.fields from (select ${ENTRY} from records where id = $1 and deleted_at is null) r
       join models m on m.id = r.model`,
      [parse(z.uuid(), id)],
    );
    if (!rows[0] || !sees(access, rows[0].model)) throw new KeteError('record_unknown', 404);
    const { fields, ...entry } = rows[0];
    return show(access, fields, entry);
  }

  async function filtered<Q extends z.infer<typeof Query> | z.infer<typeof Summary>>(
    tx: Scoped,
    access: Access,
    query: Q,
  ) {
    const model = await lockModel(tx, access, query.model, false);
    const fields = seenFields(access, model.id, model.fields);
    const params = new Params();
    const where = [`model_id = ${params.add(model.id)}::uuid`, 'deleted_at is null'];
    for (const c of query.where) where.push(conditionSql(fields, c, params, query.asker));
    return { query, model, fields, params, where: where.join(' and ') };
  }

  /** One page of records, filtered and sorted by the database. */
  async function list(tx: Scoped, access: Access, request: Query) {
    const { query, model, fields, params, where } = await filtered(
      tx,
      access,
      parse(Query, request),
    );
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

  async function count(tx: Scoped, access: Access, request: Query): Promise<number> {
    const { params, where } = await filtered(tx, access, parse(Query, request));
    const { rows } = await tx.query<{ n: number }>(
      `select count(*)::int as n from records where ${where}`,
      params.list,
    );
    return rows[0]!.n;
  }

  /** Counts, adds up and shares out, by the database: exact, and through the same door as `list`. */
  async function summary(tx: Scoped, access: Access, request: Summary): Promise<SummaryResult> {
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
  async function search(tx: Scoped, access: Access, text: string, limit = 20) {
    const asked = parse(z.string().trim().min(1).max(200), text);
    const seen = await models(tx, access);
    const keys = Object.fromEntries(seen.map((m) => [m.id, m.fields.map((f) => f.key)]));
    const { rows } = await tx.query<{ id: string; model: string; title: string }>(
      `select id, model_id as model, title from records r
       where deleted_at is null and model_id = any($1::uuid[]) and exists (
         select 1 from jsonb_each_text(r.values) v
         where $2::jsonb -> r.model_id::text ? v.key
           and position(kete_fold($3) in kete_fold(v.value)) > 0)
       order by position(kete_fold($3) in kete_fold(title)) <> 1, updated_at desc, id limit $4`,
      [Object.keys(keys), JSON.stringify(keys), asked, Math.min(Math.max(limit, 1), 100)],
    );
    return rows;
  }

  /** Newest first. What someone may not see is left out of the story. */
  async function history(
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
    if (before)
      where.push(`position < ${params.add(parse(z.string().regex(/^\d{1,18}$/), before))}`);
    const { rows } = await tx.query<ChangeRow>(
      `select ${CHANGE} from changes where ${where.join(' and ')}
       order by position desc limit ${params.add(size)}`,
      params.list,
    );
    return {
      changes: rows.map((c) => view(c, access)).filter((c) => c !== null),
      next: rows.length === size ? rows.at(-1)!.position : null,
    };
  }

  return { write, decide, undo, models, get, list, count, summary, search, history };
}
export type Base = ReturnType<typeof createBase>;

const publicPart = ({ ops: _, position: __, ...change }: ChangeRow): Change => change;

/** A change as this access may read it, or null when nothing in it is theirs to see. */
function view(row: ChangeRow, access: Access): Change | null {
  const change = publicPart(row);
  const effects: Effect[] = [];
  for (const e of change.effects) {
    const model = e.on === 'model' ? e.id : e.model;
    if (!sees(access, model)) continue;
    const hidden = hiddenKeys(access, model);
    if (e.on === 'model') {
      const cut = (s: ModelState | null) =>
        s && { ...s, fields: s.fields.filter((f) => !hidden.includes(f.key)) };
      effects.push({ ...e, before: cut(e.before), after: cut(e.after) });
    } else {
      const cut = (s: RecordState | null) =>
        s && { values: without(s.values, hidden), sources: without(s.sources, hidden) };
      const seen = { ...e, before: cut(e.before), after: cut(e.after) };
      // Only something hidden moved: say nothing, not even that something did.
      if (hidden.length && seen.before && isDeepStrictEqual(seen.before, seen.after)) continue;
      effects.push(seen);
    }
  }
  return effects.length || !change.effects.length ? { ...change, effects } : null;
}

/** Each value written keeps its source. A person says; an agent deduces unless it tells better. */
function sourcesOf(
  actor: Actor,
  current: Sources,
  patch: Record<string, unknown>,
  values: Values,
  given: Sources,
): Sources {
  const next = { ...current };
  for (const key of Object.keys(patch)) {
    if (values[key] === undefined) {
      delete next[key];
      continue;
    }
    const source = given[key] ?? { how: actor.kind === 'person' ? 'said' : 'deduced' };
    // Only a person says or confirms: an agent cannot sign in their place.
    next[key] =
      actor.kind === 'agent' && (source.how === 'said' || source.how === 'confirmed')
        ? { ...source, how: 'read' }
        : source;
  }
  return next;
}

async function saveModel(tx: Scoped, id: string, state: ModelState | null) {
  await (state
    ? tx.query(
        `update models set name = $2, description = $3, fields = $4, version = version + 1,
           updated_at = now(), deleted_at = null where id = $1`,
        [id, state.name, state.description, JSON.stringify(state.fields)],
      )
    : tx.query(
        'update models set deleted_at = now(), version = version + 1, updated_at = now() where id = $1',
        [id],
      ));
}

async function saveEntry(tx: Scoped, id: string, state: RecordState | null) {
  await (state
    ? tx.query(
        `update records set title = $2, values = $3, sources = $4, version = version + 1,
           updated_at = now(), deleted_at = null where id = $1`,
        [id, state.values[TITLE], JSON.stringify(state.values), JSON.stringify(state.sources)],
      )
    : tx.query(
        'update records set deleted_at = now(), version = version + 1, updated_at = now() where id = $1',
        [id],
      ));
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

/** What the database refuses, said with a code. */
function named(error: unknown): never {
  const { constraint } = error as { constraint?: string };
  if (constraint === 'models_name') throw new KeteError('name_taken', 409);
  if (constraint === 'models_pkey' || constraint === 'records_pkey')
    throw new KeteError('id_taken', 409);
  throw error;
}

function parse<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const read = schema.safeParse(raw);
  if (read.success) return read.data;
  throw new KeteError('bad_request', 400, {
    issues: read.error.issues.slice(0, 20).map((i) => ({ at: i.path.join('.'), what: i.message })),
  });
}
