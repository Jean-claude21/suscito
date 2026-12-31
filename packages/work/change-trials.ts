// Tries a change of a skill on works of before, and compares with what people kept of them.
import { isDeepStrictEqual } from 'node:util';
import type { Field, RecordState, StoredField, Values } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { byHand, isWritten } from './corrections.ts';
import type { Holders } from './holders.ts';
import type { Learning } from './learning.ts';
import type { Kit, RunState } from './model.ts';
import type { Trials } from './trials.ts';
import { triedIn } from './tried.ts';

/** Each one is a work of an agent: enough to see, not enough to cost. */
const WORKS = 3;

/**
 * `right`: a person had corrected it, and would not have to any more. `still`: they would. `same`: it was
 * right and stays so. `lost`: it was right, and is no longer. `read`: words, for a person to judge.
 */
export type Verdict = 'right' | 'still' | 'same' | 'lost' | 'read';
export interface Compared {
  /** Whose field it is: a model, an action, or the result. */
  model: string | null;
  /** The record, when it is still that one. */
  record: string | null;
  key: string;
  label: string;
  /** For a request: how to show its values. */
  field: Field | null;
  was: unknown;
  kept: unknown;
  now: unknown;
  verdict: Verdict;
}
export interface ChangeTried {
  /** The trial. */
  id: string;
  /** The work it does again, and its matter. */
  work: string;
  case: string;
  title: string;
  state: 'working' | 'done' | 'stopped';
  corrected: number;
  compared: Compared[];
}
interface Written {
  record: string;
  model: string;
  before: RecordState | null;
  after: RecordState;
}

export function createChangeTrials({
  base,
  attributions,
  skillChange,
  correctedIn,
  tryOut,
}: Kit & Holders & Learning & Trials) {
  const writtenIn = async (tx: Scoped, run: string) =>
    (
      await tx.query<Written>(
        `select record_id as record, model_id as model, before, after from run_records
         where run_id = $1 order by at`,
        [run],
      )
    ).rows;

  /** Launches it on the last works that followed this skill: those people corrected first. */
  async function tryChange(tx: Scoped, id: string, by: Actor): Promise<string[]> {
    const change = await skillChange(tx, id);
    if (change.state !== 'proposed') throw new KeteError('already_decided', 409);
    const before = await tx.query('select 1 from cases where tries_change = $1 limit 1', [id]);
    if (before.rowCount) throw new KeteError('already_tried', 409);
    const { rows } = await tx.query<{ run: string; case: string; attribution: string }>(
      `select r.id as run, r.case_id as "case", r.attribution_id as attribution
       from skill_uses u join runs r on r.id = u.run_id
       join cases k on k.id = r.case_id and k.kind = 'case' and not k.private
       where u.skill_id = $1 and r.attribution_id is not null
         and (exists (select 1 from corrections c where c.run_id = r.id)
           or exists (select 1 from run_records w where w.run_id = r.id and w.seen_at is not null)
           or exists (select 1 from requests q where q.run_id = r.id and q.state = 'answered'
             and q.kind in ('action', 'result') and q.answer ->> 'do' = 'accept'))
       order by exists (select 1 from corrections c where c.run_id = r.id) desc, u.at desc limit 12`,
      [change.skill],
    );
    const held = new Set((await attributions(tx)).map((a) => a.id));
    const made: string[] = [];
    for (const w of rows) {
      if (made.length >= WORKS) break;
      if (!held.has(w.attribution)) continue;
      const were = (await writtenIn(tx, w.run)).map(({ record, before: state }) => ({
        record,
        state,
      }));
      await tx.query('savepoint one_trial');
      try {
        const again = { change: id, run: w.run, were };
        made.push(await tryOut(tx, w.attribution, by, { case: w.case }, again));
      } catch (error) {
        // What woke it then no longer does: another one is taken.
        if (!(error instanceof KeteError)) throw error;
        await tx.query('rollback to savepoint one_trial');
      }
      await tx.query('release savepoint one_trial');
    }
    if (!made.length) throw new KeteError('nothing_to_try', 409);
    return made;
  }

  function verdictOf(
    field: Field | StoredField,
    corrected: boolean,
    kept: unknown,
    now: unknown,
  ): Verdict {
    if (isDeepStrictEqual(kept ?? null, now ?? null)) return corrected ? 'right' : 'same';
    if (field.kind === 'text') return 'read';
    return corrected ? 'still' : 'lost';
  }

  /** What came of each trial, field by field. */
  async function changeTried(tx: Scoped, id: string): Promise<ChangeTried[]> {
    const { rows } = await tx.query<{
      id: string;
      work: string;
      case: string;
      title: string;
      state: RunState;
      trying: string;
    }>(
      `select k.id, k.tries_run as work, o.case_id as "case", k.title, r.state, r.id as trying from cases k
       join runs o on o.id = k.tries_run
       join lateral (select id, state from runs where case_id = k.id order by position desc limit 1) r on true
       where k.tries_change = $1
       order by exists (select 1 from corrections c where c.run_id = o.id) desc, o.position desc`,
      [id],
    );
    if (!rows.length) return [];
    const models = new Map((await base.models(tx, { level: 'manage' })).map((m) => [m.id, m]));
    const all: ChangeTried[] = [];
    for (const { state, ...of } of rows) {
      const corrected = await correctedIn(tx, [of.work]);
      const done = state === 'done' || state === 'skipped';
      const compared: Compared[] = [];
      const add = (field: Field | StoredField, wrong: boolean, one: Omit<Compared, 'verdict'>) =>
        compared.push({ ...one, verdict: verdictOf(field, wrong, one.kept, one.now) });
      const tried = done ? await triedIn(tx, of.id) : [];
      // How it leaves each record, in the end.
      const left = new Map<string, { model: string; values: Values; fresh: boolean }>();
      for (const t of tried)
        if (t.kind === 'change')
          for (const e of t.body.effects)
            if (e.on === 'record' && e.after)
              left.set(e.id, {
                model: e.model,
                values: e.after.values,
                fresh: left.get(e.id)?.fresh ?? !e.before,
              });
      if (done)
        for (const w of await writtenIn(tx, of.work)) {
          // One it makes again has another id: the first of the same model answers for it.
          const again = w.before
            ? left.get(w.record)
            : [...left.values()].find((l) => l.fresh && l.model === w.model);
          if (again && !w.before) again.fresh = false;
          for (const field of models.get(w.model)?.fields ?? []) {
            const was = byHand(field, w.after.values[field.key]);
            const had = byHand(field, w.before?.values[field.key]);
            if (!isWritten(field) || isDeepStrictEqual(had, was)) continue;
            const c = corrected.find((o) => o.record === w.record && o.key === field.key);
            add(field, !!c, {
              model: w.model,
              record: w.record,
              key: field.key,
              label: field.label,
              field: null,
              was,
              kept: c ? c.now : was,
              now: byHand(field, (again?.values ?? w.before?.values)?.[field.key]) ?? null,
            });
          }
        }
      if (done) {
        const { rows: asked } = await tx.query<{
          kind: 'action' | 'result';
          body: { action?: string; fields?: Field[]; values?: Values };
          answer: { values?: Values };
        }>(
          `select kind, body, answer from requests where run_id = $1 and state = 'answered'
             and kind in ('action', 'result') and answer ->> 'do' = 'accept' and not body ? 'step'
           order by at`,
          [of.work],
        );
        const given = await tx.query<{ values: Values }>(
          'select values from facts where run_id = $1 order by at desc limit 1',
          [of.trying],
        );
        for (const { kind, body, answer } of asked) {
          const now =
            kind === 'action'
              ? tried.flatMap((t) =>
                  t.kind === 'action' && t.body.name === body.action ? [t.body.input] : [],
                )[0]
              : given.rows[0]?.values;
          for (const field of body.fields ?? []) {
            const was = body.values?.[field.key];
            if (was === undefined) continue;
            const kept = answer.values?.[field.key] ?? was;
            add(field, !isDeepStrictEqual(kept, was), {
              model: null,
              record: null,
              key: field.key,
              label: field.label,
              field,
              was,
              kept,
              now: now?.[field.key] ?? null,
            });
          }
        }
      }
      all.push({
        id: of.id,
        work: of.work,
        case: of.case,
        title: of.title,
        state: done
          ? 'done'
          : ['failed', 'asked', 'dropped'].includes(state)
            ? 'stopped'
            : 'working',
        corrected: corrected.length,
        compared,
      });
    }
    return all;
  }

  return { tryChange, changeTried };
}
