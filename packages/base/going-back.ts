// Going back: on a change, on a record as it was, or on all that someone did over a while.
import { isDeepStrictEqual } from 'node:util';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { type Access, hiddenKeys, seenFields, without } from './access.ts';
import { modelState, recordState } from './apply.ts';
import { isDerived } from './fields.ts';
import { isFrozen } from './form.ts';
import { follow, putBack, sameButFollowed } from './gather.ts';
import {
  type Change,
  CHANGE,
  type ChangeRow,
  type EntryRow,
  ENTRY,
  lockEntry,
  lockModel,
  type ModelRow,
  MODEL,
  view,
} from './model.ts';
import type { Effect, Op } from './ops.ts';
import { named, saveEntry, saveModel } from './saving.ts';
import type { WriteRequest } from './trying.ts';
import { holdUnique } from './unique.ts';
import type { Values } from './values.ts';

/** The door it says it came through: a value found again is not a new one. */
export const BACK = 'back';
/** What one person writes in a row is one version, not ten. */
const IN_A_ROW = 10 * 60_000;
const MOST = 500;

/** A record as it was, between two changes. */
export interface Version {
  /** The change that left it so; `undo:` before it when it was taken back. */
  id: string;
  at: Date;
  actor: Actor;
  via: string;
  values: Values;
}
export interface TakenBack {
  change: Change;
  /** `part`: what nobody touched since. `kept`: nothing of it. */
  how: 'whole' | 'part' | 'kept';
  /** Why something stays: the code of what stood in the way. */
  why?: string;
  /** Whoever wrote after it. */
  since?: Actor;
  /** Record by record, the fields put back when it is only a part. */
  back?: Record<string, string[]>;
}

interface Needs {
  alive(tx: Scoped): Promise<Map<string, ModelRow>>;
  lockChange(tx: Scoped, access: Access, id: string): Promise<ChangeRow>;
  told(tx: Scoped, change: Change, followed: Effect[]): Promise<void>;
  write(tx: Scoped, access: Access, request: WriteRequest): Promise<Change>;
  run(tx: Scoped, access: Access, actor: Actor, ops: Op[]): Promise<unknown>;
}

export function createGoingBack({ alive, lockChange, told, write, run }: Needs) {
  /** Puts back what a change found, and tells nobody yet. */
  async function turn(tx: Scoped, access: Access, id: string, by: Actor) {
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
    return { row: rows[0]!, followed };
  }

  /** Puts back what a change found. Refused when something was written since on the same things. */
  async function undo(tx: Scoped, access: Access, id: string, by: Actor): Promise<Change> {
    const { row, followed } = await turn(tx, access, id, by);
    await told(tx, row, followed);
    return view(row, access)!;
  }

  /** What a record was, oldest first. The last is what it is, save for what is worked out. */
  async function versions(tx: Scoped, access: Access, record: string): Promise<Version[]> {
    const entry = await lockEntry(tx, access, record);
    const model = await lockModel(tx, access, entry.model, false);
    const hidden = hiddenKeys(access, model.id);
    const worked = model.fields.filter(isDerived).map((f) => f.key);
    const { rows } = await tx.query<
      Pick<ChangeRow, 'id' | 'state' | 'actor' | 'via' | 'effects' | 'undoneBy'> & {
        done: Date;
        undone: Date | null;
      }
    >(
      `select id, state, actor, via, effects, undone_by as "undoneBy",
         coalesce(decided_at, at) as done, undone_at as undone
       from changes where effects @> $1::jsonb and state in ('applied', 'undone')
       order by position desc limit ${MOST}`,
      [JSON.stringify([{ on: 'record', id: record }])],
    );
    const found: Version[] = [];
    for (const c of rows.reverse())
      for (const e of c.effects) {
        if (e.on !== 'record' || e.id !== record) continue;
        const { id, actor, via, done: at } = c;
        if (e.after) found.push({ id, at, actor, via, values: e.after.values });
        if (c.undone && e.before)
          found.push({
            id: `undo:${id}`,
            at: c.undone,
            actor: c.undoneBy ?? actor,
            via: BACK,
            values: e.before.values,
          });
      }
    found.sort((a, b) => a.at.getTime() - b.at.getTime());
    const said = (v: Version) => without(v.values, worked);
    const kept: Version[] = [];
    for (const one of found) {
      const v = { ...one, values: without(one.values, hidden) };
      const last = kept.at(-1);
      if (last && isDeepStrictEqual(said(last), said(v))) continue;
      const row =
        last &&
        last.actor.id === v.actor.id &&
        last.via === v.via &&
        v.via !== BACK &&
        v.at.getTime() - last.at.getTime() < IN_A_ROW;
      if (row) kept[kept.length - 1] = v;
      else kept.push(v);
    }
    return kept;
  }

  /** Writes a record as it was then. It is a change as any other: what holds the record holds here. */
  async function restore(
    tx: Scoped,
    access: Access,
    actor: Actor,
    { record, version, expect }: { record: string; version: string; expect?: number | undefined },
  ): Promise<Change> {
    const was = (await versions(tx, access, record)).find((v) => v.id === version);
    if (!was) throw new KeteError('version_unknown', 404);
    const entry = await lockEntry(tx, access, record);
    const model = await lockModel(tx, access, entry.model, false);
    const values: Record<string, unknown> = {};
    for (const f of seenFields(access, model.id, model.fields)) {
      if (f.archived || isDerived(f)) continue;
      if (!isDeepStrictEqual(entry.values[f.key], was.values[f.key]))
        values[f.key] = was.values[f.key] ?? null;
    }
    if (!Object.keys(values).length) throw new KeteError('same_version', 409);
    return write(tx, access, {
      actor,
      via: BACK,
      ops: [{ kind: 'record.update', record, values, ...(expect && { expect }) }],
    });
  }

  /** Whoever wrote last on one of its records, after this change. */
  async function writer(tx: Scoped, change: ChangeRow): Promise<Actor | undefined> {
    const { rows } = await tx.query<{ actor: Actor }>(
      `select actor from changes where position > $1 and state = 'applied'
         and exists (select 1 from jsonb_array_elements(effects) e where e ->> 'id' = any($2))
       order by position desc limit 1`,
      [change.position, change.effects.map((e) => e.id)],
    );
    return rows[0]?.actor;
  }
  /** The fields of a change that are still as it left them, with what they were before. */
  async function untouched(tx: Scoped, access: Access, change: ChangeRow): Promise<Op[]> {
    const ops: Op[] = [];
    for (const e of change.effects) {
      // What was made or removed goes whole, or stays.
      if (e.on !== 'record' || !e.before || !e.after) continue;
      const entry = await lockEntry(tx, access, e.id).catch(() => null);
      if (!entry) continue;
      const model = await lockModel(tx, access, entry.model, false);
      const values: Record<string, unknown> = {};
      for (const f of seenFields(access, model.id, model.fields)) {
        if (f.archived || isDerived(f)) continue;
        const [was, left, now] = [e.before.values, e.after.values, entry.values].map(
          (v) => v[f.key],
        );
        if (!isDeepStrictEqual(was, left) && isDeepStrictEqual(now, left))
          values[f.key] = was ?? null;
      }
      if (Object.keys(values).length)
        ops.push({ kind: 'record.update', record: e.id, values, sources: {} });
    }
    return ops;
  }
  /** Settled since: it was sent, or signed. Nobody goes back behind that. */
  async function settled(tx: Scoped, change: ChangeRow, models: Map<string, ModelRow>) {
    const { rows } = await tx.query<EntryRow>(
      `select ${ENTRY} from records where id = any($1::uuid[]) and deleted_at is null`,
      [change.effects.flatMap((e) => (e.on === 'record' ? [e.id] : []))],
    );
    return rows.some((r) => isFrozen(models.get(r.model)?.freeze, r.values));
  }

  /**
   * Goes back on several changes, newest first. Each is put back whole if it can be; otherwise what
   * nobody touched since; otherwise it stays, and it is said why. `dry`: the very same, then nothing
   * of it stays and nobody hears of it.
   */
  async function takeBack(
    tx: Scoped,
    access: Access,
    by: Actor,
    ids: string[],
    { dry = false }: { dry?: boolean } = {},
  ): Promise<TakenBack[]> {
    const all: TakenBack[] = [];
    if (dry) await tx.query('savepoint dry');
    for (const id of ids) {
      const row = await lockChange(tx, access, id);
      const change = view(row, access)!;
      const attempt = async (job: () => Promise<void>): Promise<string | null> => {
        await tx.query('savepoint back');
        try {
          await job();
          await tx.query('release savepoint back');
          return null;
        } catch (error) {
          if (!(error instanceof KeteError)) throw error;
          await tx.query('rollback to savepoint back');
          return error.code;
        }
      };
      const models = await alive(tx);
      if (await settled(tx, row, models)) {
        all.push({ change, how: 'kept', why: 'record_frozen' });
        continue;
      }
      let why = await attempt(async () => {
        const done = await turn(tx, access, id, by);
        if (!dry) await told(tx, done.row, done.followed);
      });
      if (!why) {
        all.push({ change, how: 'whole' });
        continue;
      }
      const since = await writer(tx, row);
      const ops = why === 'changed_since' ? await untouched(tx, access, row) : [];
      if (ops.length) {
        const stopped = await attempt(async () => {
          if (dry) await run(tx, access, by, ops);
          else await write(tx, access, { actor: by, via: BACK, ops });
        });
        if (!stopped) {
          const back = Object.fromEntries(
            ops.flatMap((o) =>
              o.kind === 'record.update' ? [[o.record, Object.keys(o.values)]] : [],
            ),
          );
          all.push({ change, how: 'part', why, back, ...(since && { since }) });
          continue;
        }
        why = stopped;
      }
      all.push({ change, how: 'kept', why, ...(since && { since }) });
    }
    if (dry) {
      await tx.query('rollback to savepoint dry');
      await tx.query('release savepoint dry');
    }
    return all;
  }

  return { undo, versions, restore, takeBack };
}
