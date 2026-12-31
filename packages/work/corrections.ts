// What people change in the work of an agent, and which skill that work followed.
import { isDeepStrictEqual } from 'node:util';
import { type Change, type Field, isDerived, type StoredField, type Values } from '@kete/base';
import type { Actor, Scoped } from '@kete/core';
import { type Ask, json, type Kit } from './model.ts';

/** Later, the world moved: it is no longer the work that was wrong. */
const DAYS = 7;
/** Beyond, someone is tidying up. */
const MANY = 20;

export interface Correction {
  id: string;
  run: string;
  request: string | null;
  record: string | null;
  /** Of the record. */
  model: string | null;
  /** Empty: a remark about the whole. */
  key: string;
  label: string;
  was: unknown;
  now: unknown;
  said: string;
  actor: Actor;
  at: Date;
}
export const CORRECTION = `c.id, c.run_id as run, c.request_id as request, c.record_id as record,
  (select w.model_id from run_records w where w.run_id = c.run_id and w.record_id = c.record_id) as model,
  c.key, c.label, c.was, c.now, c.said, c.actor, c.at`;

type OfRecord = Extract<Change['effects'][number], { on: 'record' }>;
const same = (a: unknown, b: unknown) => isDeepStrictEqual(a ?? null, b ?? null);

/** Of a value, what someone wrote: in lines, some columns are worked out from the others. */
export function byHand(f: StoredField | Field, value: unknown): unknown {
  if (f.kind !== 'lines' || !Array.isArray(value)) return value;
  const kept = f.columns.filter((c) => !isDerived(c as Field)).map((c) => c.key);
  return value.map((line: Values) =>
    Object.fromEntries(kept.flatMap((key) => (key in line ? [[key, line[key]]] : []))),
  );
}
/** What someone answers for in a record: not what is worked out, nor where it stands. */
export const isWritten = (f: StoredField | Field) =>
  !isDerived(f as Field) && !(f.kind === 'choice' && f.step) && !('archived' in f && f.archived);

export function createCorrections({ base }: Kit) {
  /** An agent wrote in records: what they were before this work, and as it leaves them. */
  async function wrote(tx: Scoped, run: string, change: Change, seen = false): Promise<void> {
    // Whole, whatever this agent may see of it: a trial puts the record back as it was.
    const { rows } = await tx.query<{ effects: Change['effects'] }>(
      'select effects from changes where id = $1',
      [change.id],
    );
    for (const e of rows[0]?.effects ?? []) {
      if (e.on !== 'record' || !e.after) continue;
      await tx.query(
        `insert into run_records (space_id, run_id, record_id, model_id, before, after, seen_at)
         values (kete_space(), $1, $2, $3, $4, $5, case when $6 then now() end)
         on conflict (run_id, record_id) do update set after = excluded.after, at = excluded.at`,
        [run, e.id, e.model, e.before ? json(e.before) : null, json(e.after), seen],
      );
    }
  }
  async function keep(
    tx: Scoped,
    given: {
      run: string;
      request?: string;
      record?: string;
      key?: string;
      label?: string;
      was?: unknown;
      now?: unknown;
      said?: string;
      by: Actor;
    },
  ): Promise<void> {
    await tx.query(
      `insert into corrections (space_id, run_id, request_id, record_id, key, label, was, now, said, actor)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (run_id, coalesce(request_id, record_id), key) do update
         set now = excluded.now, said = excluded.said, actor = excluded.actor, at = excluded.at`,
      [
        given.run,
        given.request ?? null,
        given.record ?? null,
        given.key ?? '',
        given.label ?? '',
        json(given.was ?? null),
        json(given.now ?? null),
        given.said ?? '',
        json(given.by),
      ],
    );
  }

  /** Told of every change of the base. The works a person corrected in it. */
  async function noticed(tx: Scoped, change: Change): Promise<string[]> {
    const records = change.effects.filter((e): e is OfRecord => e.on === 'record');
    if (!records.length || records.length > MANY || change.via === 'import') return [];
    // What an agent proposed and a person accepted is its work, and it was looked at.
    if (change.actor.kind === 'agent' && change.state === 'applied') {
      const { rows } = await tx.query<{ run: string }>(
        'select run_id as run from requests where change_id = $1 and run_id is not null',
        [change.id],
      );
      if (rows[0]) await wrote(tx, rows[0].run, change, true);
      return [];
    }
    const back = change.state === 'undone';
    const by = back ? (change as { undoneBy?: Actor | null }).undoneBy : change.actor;
    if (by?.kind !== 'person') return [];
    const touched = new Set<string>();
    let models: Map<string, StoredField[]> | undefined;
    for (const e of records) {
      const { rows } = await tx.query<{
        run: string;
        before: { values: Values } | null;
        after: { values: Values };
      }>(
        `select w.run_id as run, w.before, w.after from run_records w join runs r on r.id = w.run_id
         where w.record_id = $1 and w.at > now() - make_interval(days => $2)
         order by w.at desc`,
        [e.id, DAYS],
      );
      if (!rows.length) continue;
      models ??= new Map(
        (await base.models(tx, { level: 'manage' })).map((m) => [m.id, m.fields as StoredField[]]),
      );
      const now = back ? e.before : e.after;
      const taken = new Set<string>();
      for (const w of rows) {
        await tx.query(
          'update run_records set seen_at = now() where run_id = $1 and record_id = $2',
          [w.run, e.id],
        );
        const of = { run: w.run, record: e.id };
        if (!now) {
          // Made by the agent, removed by a person: all of it was wrong.
          if (!w.before) {
            await keep(tx, { ...of, by });
            touched.add(w.run);
          }
          continue;
        }
        for (const f of models.get(e.model) ?? []) {
          const left = byHand(f, w.after.values[f.key]);
          // Each value is of the last one who wrote it.
          if (!isWritten(f) || same(byHand(f, w.before?.values[f.key]), left) || taken.has(f.key))
            continue;
          taken.add(f.key);
          // It took something away, and it was filled again: that is a correction as well.
          const is = byHand(f, now.values[f.key]);
          if (same(is, left))
            await tx.query(
              'delete from corrections where run_id = $1 and record_id = $2 and key = $3',
              [w.run, e.id, f.key],
            );
          else {
            await keep(tx, { ...of, key: f.key, label: f.label, was: left, now: is, by });
            touched.add(w.run);
          }
        }
      }
    }
    return [...touched];
  }

  /** A person answered a request: what they changed in it, or said of it. */
  async function answered(
    tx: Scoped,
    asked: Ask,
    by: Actor,
    given: { do: string; text: string; values?: Record<string, unknown> | undefined },
  ): Promise<string[]> {
    const { run, id } = asked;
    if (!run || asked.trial || asked.body.step || !asked.agent) return [];
    if (!['action', 'result', 'change'].includes(asked.kind)) return [];
    const of = { run, request: id, by };
    let any = false;
    if (given.do === 'refuse' && given.text) {
      await keep(tx, { ...of, said: given.text });
      any = true;
    }
    if (given.do === 'accept' && given.values) {
      const was = (asked.body.values ?? {}) as Values;
      const fields = (asked.body.fields ?? []) as Field[];
      for (const [key, now] of Object.entries(given.values)) {
        // What it left empty and they filled is what it did not know.
        if (was[key] === undefined || same(was[key], now)) continue;
        const label = fields.find((f) => f.key === key)?.label ?? key;
        await keep(tx, { ...of, key, label, was: was[key], now });
        any = true;
      }
    }
    return any ? [run] : [];
  }

  /** What was corrected in these works, the oldest first. */
  async function correctedIn(tx: Scoped, works: string[]): Promise<Correction[]> {
    const { rows } = await tx.query<Correction>(
      `select ${CORRECTION} from corrections c where c.run_id = any($1::uuid[]) order by c.at`,
      [works],
    );
    return rows;
  }

  return { wrote, noticed, answered, correctedIn };
}
export type Corrections = ReturnType<typeof createCorrections>;
