// One operation on the base: what it does, what it finds by itself, and who must decide of it.
import { isDeepStrictEqual } from 'node:util';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { type Access, hiddenKeys, requireWrite, seenFields } from './access.ts';
import { fieldsProblem, isDerived, linksIn, type StoredField, TITLE } from './fields.ts';
import { derived, isFrozen } from './form.ts';
import { gathersFrom } from './gather.ts';
import { checkFreeze, type Freeze, frozenError } from './freeze.ts';
import { type Entry, lockEntry, lockModel, type Model, upToDate } from './model.ts';
import type { Effect, ModelState, Op, RecordState, Sources } from './ops.ts';
import { checkRules, seenRules } from './rules.ts';
import { saveEntry, saveModel } from './saving.ts';
import { number } from './serials.ts';
import { checkShape, keepUnseen } from './shape.ts';
import { fillLines, type Starts, startsOf } from './starting.ts';
import { applyValues, type Value, type Values } from './values.ts';

export interface Applied {
  effect: Effect | null;
  /** A person must decide. */
  ask: boolean;
  /** The operation with what it found by itself: done again, it does the same. */
  op?: Op;
}

export const modelState = (m: Model): ModelState => ({
  name: m.name,
  description: m.description,
  fields: m.fields,
  ...(m.rules.length && { rules: m.rules }),
  ...(m.freeze && { freeze: m.freeze }),
});

export const recordState = (e: Entry): RecordState => ({ values: e.values, sources: e.sources });

const present = (starts: Starts): Values =>
  Object.fromEntries(
    Object.entries(starts).filter((one): one is [string, Value] => one[1] !== null),
  );
/** What someone really wrote: the rest is worked out. */
const written = (fields: StoredField[], given: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(given).filter(([key]) => !fields.some((f) => f.key === key && isDerived(f))),
  );

/** Someone who cannot see the step that settles a record leaves it as it is. */
function nextFreeze(
  access: Access,
  { id, freeze }: Model,
  asked: Freeze | null | undefined,
): Freeze | undefined {
  const hidden = hiddenKeys(access, id);
  if (asked === undefined || (freeze && hidden.includes(freeze.field))) return freeze ?? undefined;
  if (!asked) return undefined;
  const kept = (freeze?.open ?? []).filter((key) => hidden.includes(key));
  return { ...asked, open: [...new Set([...asked.open, ...kept])] };
}

/** Applies one operation. */
export async function apply(
  tx: Scoped,
  access: Access,
  actor: Actor,
  op: Op,
  /** The day it is for who writes. */
  day: string,
): Promise<Applied> {
  if (op.kind.startsWith('model.')) {
    if (access.level === 'read') throw new KeteError('not_allowed', 403);
  }
  // Shaping the models is for whoever manages them; others may only suggest it.
  const shaping = access.level !== 'manage';
  switch (op.kind) {
    case 'model.create': {
      const { name, description, fields, rules = [] } = op;
      const freeze = op.freeze ?? undefined;
      checkShape(fields);
      checkRules(fields, rules);
      checkFreeze(fields, freeze);
      await tx.query(
        `insert into models (id, space_id, name, description, fields, rules, settled)
         values ($1, kete_space(), $2, $3, $4, $5, $6)`,
        [
          op.id,
          name,
          description,
          JSON.stringify(fields),
          JSON.stringify(rules),
          freeze ? JSON.stringify(freeze) : null,
        ],
      );
      const after = {
        name,
        description,
        fields,
        ...(rules.length && { rules }),
        ...(freeze && { freeze }),
      };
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
        fields = [...keepUnseen(access, model.id, model.fields, op.fields), ...kept];
        checkShape(fields);
      }
      // A rule they cannot read is left as it is too.
      const read = seenRules(access, model.id, model.rules);
      const rules = op.rules
        ? [...model.rules.filter((r) => !read.includes(r)), ...op.rules]
        : model.rules;
      checkRules(fields, rules);
      const freeze = nextFreeze(access, model, op.freeze);
      checkFreeze(fields, freeze);
      const after: ModelState = {
        name: op.name ?? model.name,
        description: op.description ?? model.description,
        fields,
        ...(rules.length && { rules }),
        ...(freeze && { freeze }),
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
        others.rows.some(
          (o) =>
            linksIn(o.fields).some((l) => l.model === model.id) || gathersFrom(o.fields, model.id),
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
      const given = op.starts ? op.values : await fillLines(tx, access, fields, op.values);
      const starts =
        op.starts ??
        (await startsOf(tx, {
          access,
          actor,
          day,
          fields: model.fields,
          given,
          current: null,
        }));
      const live = model.fields.filter((f) => !f.archived);
      const { values: read, problems } = applyValues(fields, present(starts), given, true, live);
      if (problems.length) throw new KeteError('bad_values', 422, { problems });
      const values = await number(tx, model.id, live, derived(live, read), day);
      const after = {
        values,
        sources: sourcesOf(actor, {}, written(live, given), values, op.sources),
      };
      await tx.query(
        `insert into records (id, space_id, model_id, title, values, sources, made_by)
         values ($1, kete_space(), $2, $3, $4, $5, $6)`,
        [
          op.id,
          model.id,
          values[TITLE],
          JSON.stringify(values),
          JSON.stringify(after.sources),
          op.made ?? actor.id,
        ],
      );
      return {
        effect: { on: 'record', id: op.id!, model: model.id, before: null, after },
        ask: false,
        op: { ...op, values: given, starts },
      };
    }
    case 'record.update':
    case 'record.confirm':
    case 'record.delete': {
      // Shared: its fields and rules do not change while this is written.
      await tx.query(
        'select 1 from models where id = (select model_id from records where id = $1) for share',
        [op.record],
      );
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
      const model = await lockModel(tx, access, entry.model, false);
      const frozen = isFrozen(model.freeze, entry.values);
      const refuse = () => frozenError(access, model.id, model.fields, model.freeze!, entry.values);
      if (op.kind === 'record.delete') {
        if (frozen) throw refuse();
        await saveEntry(tx, entry.id, null);
        // An agent never makes something disappear on its own.
        return { effect: effect(null), ask: actor.kind === 'agent' };
      }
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
      const given = op.starts ? op.values : await fillLines(tx, access, fields, op.values);
      const starts =
        op.starts ??
        (await startsOf(tx, {
          access,
          actor,
          day,
          fields: model.fields,
          given,
          current: entry,
        }));
      const live = model.fields.filter((f) => !f.archived);
      const current = { ...entry.values, ...present(starts) };
      for (const key of Object.keys(starts)) if (starts[key] === null) delete current[key];
      const { values: read, problems } = applyValues(fields, current, given, false, live);
      if (problems.length) throw new KeteError('bad_values', 422, { problems });
      const differs = (key: string, after: Values) =>
        !isDeepStrictEqual(entry.values[key], after[key]);
      const moved = [...new Set([...Object.keys(given), ...Object.keys(starts)])].filter((key) =>
        differs(key, read),
      );
      // Saying again what is already known changes nothing, not even where it came from.
      if (!moved.length) return { effect: null, ask: false };
      if (frozen) {
        const { field, open } = model.freeze!;
        if (moved.some((key) => key !== field && !open.includes(key))) throw refuse();
      }
      // What no longer changes keeps its results, even when the formula is another one since.
      const worked = derived(live, read, frozen ? new Set(moved) : undefined);
      const values = frozen ? worked : await number(tx, model.id, live, worked, day);
      const said = moved.filter((key) => key in given);
      const sources = sourcesOf(
        actor,
        entry.sources,
        Object.fromEntries(said.map((key) => [key, given[key]])),
        values,
        op.sources,
      );
      for (const key of moved) if (!said.includes(key)) delete sources[key];
      const after = { values, sources };
      await saveEntry(tx, entry.id, after);
      // What a person said or checked is not replaced behind their back.
      const steps = new Set(fields.flatMap((f) => (f.kind === 'choice' && f.step ? f.key : [])));
      const theirs = said.some(
        (key) => !steps.has(key) && ['said', 'confirmed'].includes(entry.sources[key]?.how ?? ''),
      );
      // Opening again what was settled is for a person.
      const reopened = frozen && !isFrozen(model.freeze, values);
      return {
        effect: effect(after),
        ask: actor.kind === 'agent' && (theirs || reopened),
        op: { ...op, values: given, starts },
      };
    }
  }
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
      actor.kind === 'agent' && ['said', 'confirmed', 'step'].includes(source.how)
        ? { ...source, how: 'read' }
        : source;
  }
  return next;
}
