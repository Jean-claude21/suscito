import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { type Actor, ActorSchema, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { type Access, hiddenKeys, requireWrite, seenFields, sees } from './access.ts';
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
  type Model,
  type Entry,
  type Change,
  lockModel,
  upToDate,
  lockEntry,
  type ModelRow,
  MODEL,
  parse,
  type ChangeRow,
  CHANGE,
  view,
  publicPart,
  type EntryRow,
  ENTRY,
} from './model.ts';
import {
  type Named,
  models,
  get,
  list,
  count,
  matches,
  summary,
  search,
  history,
} from './reading.ts';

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
        const steps = new Set(fields.flatMap((f) => (f.kind === 'choice' && f.step ? f.key : [])));
        const theirs = moved.some(
          (key) => !steps.has(key) && ['said', 'confirmed'].includes(entry.sources[key]?.how ?? ''),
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

  return { write, decide, undo, models, get, list, count, matches, summary, search, history };
}

export type Base = ReturnType<typeof createBase>;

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
