import { isDeepStrictEqual } from 'node:util';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { type Access, hiddenKeys, reachSql, requireWrite, sees } from './access.ts';
import { apply, modelState, recordState } from './apply.ts';
import { createBlocks } from './own-blocks.ts';
import { type Column, type Field, linksIn } from './fields.ts';
import { linked } from './linked.ts';
import type { Effect, ModelState, Op } from './ops.ts';
import {
  type Change,
  type ModelRow,
  MODEL,
  parse,
  type ChangeRow,
  CHANGE,
  outOfReach,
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
  counts,
  holdsOn,
  matches,
  which,
  summary,
  search,
  history,
  tryRules,
} from './reading.ts';
import { claimRules } from './rules.ts';
import { checkGathers, follow, leadsTo, putBack, sameButFollowed } from './gather.ts';
import { unnumbered } from './serials.ts';
import { mayHold } from './shape.ts';
import { Params } from './query.ts';
import type { Line } from './values.ts';
import { holdUnique } from './unique.ts';
import { named, saveEntry, saveModel } from './saving.ts';
import { createImporting } from './importing.ts';
import { createTrying, waitsFor, withIds, WriteInput, type WriteRequest } from './trying.ts';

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
  /** The day it is for who writes, as `2026-05-04`. Without it, the day in London. */
  day?: (tx: Scoped, actor: Actor) => Promise<string>;
}

/** Every method runs inside a space (`inSpace`) and obeys the access it is given. */
export function createBase({ onChange, outside, day }: BaseOptions = {}) {
  /** Links lead to live things of the right model, checked once everything is written. */
  async function checkLinks(
    tx: Scoped,
    access: Access,
    models: Map<string, ModelRow>,
    effects: Effect[],
  ) {
    const wanted: { id: string; model: string; key: string }[] = [];
    const named: Named[] = [];
    for (const e of effects) {
      if (!e.after) {
        // Those that lead to one another may go together, never one without the other.
        const kept = e.on === 'model' ? [...models.values()] : [];
        if (kept.some((m) => leadsTo(m.fields, e.id))) throw new KeteError('model_linked', 409);
        continue;
      }
      if (e.on === 'model') {
        for (const l of linksIn(e.after.fields))
          if (!(models.has(l.model) && sees(access, l.model)))
            throw new KeteError('link_unknown', 422, { key: l.key });
        checkPulls(models, e);
        checkGathers(access, models, e);
        continue;
      }
      for (const f of models.get(e.model)?.fields ?? []) {
        const now = e.after.values[f.key];
        if (now === undefined || isDeepStrictEqual(now, e.before?.values[f.key])) continue;
        const past = e.before?.values[f.key];
        // What was led to before stays: whoever writes the rest may not even see it.
        const told = JSON.stringify(past ?? null);
        if (f.kind === 'link')
          for (const id of [now].flat() as string[])
            if (!told.includes(id)) wanted.push({ id, model: f.model, key: f.key });
        if (f.kind === 'lines')
          for (const c of f.columns)
            if (c.kind === 'link')
              for (const line of now as Line[])
                if (line[c.key] && !told.includes(line[c.key] as string))
                  wanted.push({ id: line[c.key] as string, model: c.model, key: f.key });
        if (f.kind === 'file' || f.kind === 'who') {
          const before = [past ?? []].flat() as string[];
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
    const params = new Params();
    const found = await tx.query<{ id: string; model: string }>(
      `select id, model_id as model from records
       where id = any(${params.add(wanted.map((w) => w.id))}::uuid[]) and deleted_at is null
         and ${reachSql(access, params)}`,
      params.list,
    );
    const live = new Map(found.rows.map((r) => [r.id, r.model]));
    for (const w of wanted)
      if (live.get(w.id) !== w.model) throw new KeteError('link_unknown', 422, { key: w.key });
  }

  /** What it brought elsewhere is told with it: whoever waits for a sum hears of it. */
  const told = async (tx: Scoped, change: Change, followed: Effect[]) =>
    onChange?.(
      tx,
      followed.length ? { ...change, effects: [...change.effects, ...followed] } : change,
    );

  async function run(tx: Scoped, access: Access, actor: Actor, ops: Op[]) {
    const effects: Effect[] = [];
    const filled: Op[] = [];
    let ask = false;
    const today = (await day?.(tx, actor)) ?? new Date().toISOString().slice(0, 10);
    for (const op of ops) {
      const done = await apply(tx, access, actor, op, today).catch(named);
      if (done.effect) effects.push(done.effect);
      filled.push(done.op ?? op);
      ask ||= done.ask;
    }
    const models = await alive(tx);
    await checkLinks(tx, access, models, effects);
    const followed = await follow(tx, models, effects);
    await holdUnique(tx, access, models, effects);
    await claimRules(tx, access, models, effects);
    return { effects, followed, ask, ops: filled, models };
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
    await tx.query('savepoint attempt');
    const done = await run(tx, access, input.actor, withIds(input));
    const { ask, ops } = done;
    let { effects } = done;
    const waits = waitsFor(access, input, ask) && effects.length > 0;
    // A number is given when it is accepted: refused, it would leave a hole.
    if (waits) effects = unnumbered(done.models, effects);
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
    if (!waits && effects.length) await told(tx, change, done.followed);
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
    let followed: Effect[] = [];
    if (accept) {
      await tx.query('savepoint attempt');
      const done = await run(tx, access, change.actor, change.ops);
      ({ effects, followed } = done);
      // The person accepted what they were shown. Anything else must be proposed again.
      const now = unnumbered(done.models, effects);
      if (
        now.length !== change.effects.length ||
        !now.every((e, i) => sameButFollowed(done.models, e, change.effects[i]!))
      )
        throw new KeteError('changed_since', 409);
    }
    const { rows } = await tx.query<ChangeRow>(
      `update changes set state = $2, decided_by = $3, decided_at = now(), effects = $4
       where id = $1 returning ${CHANGE}`,
      [id, accept ? 'applied' : 'refused', JSON.stringify(by), JSON.stringify(effects)],
    );
    if (accept) await told(tx, rows[0]!, followed);
    return view(rows[0]!, access)!;
  }

  /** Puts back what a change found. Refused when something was written since on the same things. */
  async function undo(tx: Scoped, access: Access, id: string, by: Actor): Promise<Change> {
    const change = await lockChange(tx, access, id);
    if (change.state !== 'applied') throw new KeteError('not_applied', 409);
    const before = await alive(tx);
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
        const is = { ...e, after: now };
        if (!sameButFollowed(before, is, e) || (e.before && rows[0]!.orphan))
          throw new KeteError('changed_since', 409);
        await saveEntry(tx, e.id, e.before && putBack(before.get(e.model), e.before, now));
      }
    }
    // What comes back must still be the only one.
    const back = change.effects.map((e) => ({ ...e, before: e.after, after: e.before }) as Effect);
    const models = await alive(tx);
    const followed = await follow(tx, models, back);
    await holdUnique(tx, access, models, back);
    const { rows } = await tx.query<ChangeRow>(
      `update changes set state = 'undone', undone_by = $2, undone_at = now()
       where id = $1 returning ${CHANGE}`,
      [id, JSON.stringify(by)],
    );
    await told(tx, rows[0]!, followed);
    return view(rows[0]!, access)!;
  }

  const { preview, asIf } = createTrying(run);

  return {
    write,
    preview,
    asIf,
    decide,
    undo,
    models,
    get,
    list,
    count,
    counts,
    matches,
    holdsOn,
    which,
    summary,
    search,
    history,
    tryRules,
    linked,
    importing: createImporting({ write, preview }),
    ...createBlocks(),
  };
}

export type Base = ReturnType<typeof createBase>;

/** What is taken from another record must be there to take. What was already so stays as it is. */
function checkPulls(models: Map<string, ModelRow>, e: Effect & { on: 'model' }) {
  const pulls = (fields: ModelState['fields'] = []) =>
    fields.flatMap((f) => {
      if (f.archived) return [];
      const own =
        'start' in f && f.start && 'by' in f.start ? [{ to: f as Taker, ...f.start }] : [];
      const columns = f.kind === 'lines' ? f.columns : [];
      return [
        ...own.map((p) => ({ ...p, field: f, by: fields.find((l) => l.key === p.by) })),
        ...columns.flatMap((c) =>
          c.start
            ? [
                {
                  to: c as Taker,
                  read: c.start.read,
                  field: f,
                  by: columns.find((l) => l.key === c.start!.by),
                },
              ]
            : [],
        ),
      ];
    });
  const before = pulls(e.before?.fields).map((p) =>
    JSON.stringify([p.field.key, p.to.key, p.read]),
  );
  for (const { to, read, field, by } of pulls(e.after?.fields)) {
    if (before.includes(JSON.stringify([field.key, to.key, read]))) continue;
    const from = by?.kind === 'link' ? models.get(by.model) : undefined;
    const source = from?.fields.find((f) => f.key === read && !f.archived);
    if (!source || !mayHold(to, source))
      throw new KeteError('start_wrong', 422, { key: field.key, field: to.label });
  }
}
type Taker = Field | Column;

const alive = async (tx: Scoped) => {
  const { rows } = await tx.query<ModelRow>(`select ${MODEL} from models where deleted_at is null`);
  return new Map(rows.map((m) => [m.id, m]));
};

const lockChange = async (tx: Scoped, access: Access, id: string) => {
  const { rows } = await tx.query<ChangeRow>(
    `select ${CHANGE} from changes where id = $1 for update`,
    [id],
  );
  const change = rows[0];
  const far = change && (await outOfReach(tx, access, [change]));
  // Deciding or undoing covers all of it: one record out of reach is enough to stop.
  if (!change || far?.size || !view(change, access)) throw new KeteError('change_unknown', 404);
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
