// The steps of a matter that wait, that depend on what a result holds, or that nobody holds.
import type { Base, Values } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { createDoing, fieldsOfFact, within } from './doing.ts';
import { type Attribution, type FactRef, latest, RECORD_MOVED } from './domain.ts';
import { MADE } from './path.ts';
import { dueAt } from './due.ts';
import type { Holders } from './holders.ts';
import { type Case, type Fact, type Kit, type Run, TURNS } from './model.ts';
import type { Requests } from './requests.ts';
import { triedBase } from './tried.ts';

export type Held = Case & { plan: Record<string, number>; chain: string[] };
export type Taken = { id: string; version: number; definition: Attribution };
/** Something that happened in a matter. */
export interface Happened {
  case: string;
  name: string;
  values: Values;
  by: Fact['actor'];
  outside?: boolean;
  run?: string;
  once?: string;
  /** It was done again, even when it gives the same. */
  anew?: boolean;
}

export function createSteps(
  kit: Kit & Holders & Requests,
  {
    facts,
    runs,
    publish,
  }: {
    facts(tx: Scoped, id: string): Promise<Fact[]>;
    runs(tx: Scoped, id: string): Promise<Run[]>;
    publish(tx: Scoped, input: Happened): Promise<Fact>;
  },
) {
  const { base, kinds, zoneOf, attributions, agent, ask, trouble } = kit;
  const doing = createDoing(kit);

  /** Whether a result holds what this step asks of it. */
  async function meets(tx: Scoped, wake: Attribution['wake'], fact: string, values: Values) {
    const fields = fieldsOfFact(fact, await attributions(tx), kinds) ?? [];
    const where = wake.when.filter((c) => c.fact === fact).map(({ fact: _, ...c }) => c);
    return base.holdsOn(tx, fields, values, where).catch((error: unknown) => {
      // What it looks at is gone: it waits for nothing any more.
      if (error instanceof KeteError) return false;
      throw error;
    });
  }
  /** When it is due. Null: now. Undefined: never, there is no date to count from. */
  async function dueOf(
    tx: Scoped,
    { wake, holder, does }: Attribution,
    woken: FactRef[],
    all: Fact[],
  ): Promise<Date | null | undefined> {
    if (!wake.after) return null;
    const { from } = wake.after;
    const source =
      from === undefined ? null : doing.sourceOf(woken, all, await runs(tx, all[0]!.case));
    const entry = source ? await base.get(tx, { level: 'manage' }, source) : null;
    const person =
      does?.who ?? (holder.kind === 'agent' ? (await agent(tx, holder.id)).owner : holder.id);
    return dueAt(wake.after, new Date(), await zoneOf(tx, person), entry?.values[from ?? '']);
  }
  const rounds = (held: Held, { id }: Taken) => held.chain.filter((c) => c === id).length;

  /** Does a step that nobody holds, or asks first. What goes wrong is told, and stops nothing else. */
  async function doIt(
    tx: Scoped,
    held: Held,
    run: Run,
    attribution: Taken,
    { tired, corrected }: { tired?: boolean | undefined; corrected?: Values } = {},
  ): Promise<void> {
    const { definition } = attribution;
    const does = definition.does!;
    const trial = held.kind === 'trial';
    // A step that wakes itself, through others or not: a person looks, once.
    if (tired || rounds(held, attribution) >= (does.kind === 'make' ? 1 : TURNS))
      return trouble(tx, run, 'going_round');
    const all = await facts(tx, held.id);
    const source = doing.sourceOf(run.woken, all, await runs(tx, held.id));
    const once = does.kind === 'make' && !does.again && !!source && !trial;
    if (once)
      await tx.query(
        'select pg_advisory_xact_lock(hashtextextended($1 || kete_space()::text, 3))',
        [`${attribution.id}:${source}`],
      );
    let made = once ? await madeFor(tx, attribution.id, source) : [];
    let outside = false;
    let asked: Awaited<ReturnType<typeof doing.asks>> | null = null;
    await tx.query('savepoint step');
    try {
      if (!made.length) {
        const seen: Base = trial ? triedBase(base, held, run.id) : base;
        const draft = await doing.draft(tx, seen, does, { source, facts: all }, corrected);
        if (!draft) {
          await tx.query(`update runs set state = 'skipped', ended_at = now() where id = $1`, [
            run.id,
          ]);
          await tx.query('release savepoint step');
          return;
        }
        if (does.agree && !corrected) asked = await doing.asks(tx, does, draft);
        else {
          await within(tx, [...held.chain, attribution.id], () =>
            seen.write(
              tx,
              { level: 'manage' },
              {
                actor: { kind: 'system', id: attribution.id },
                via: 'step',
                reason: definition.name,
                owner: does.who,
                ops: draft.ops,
              },
            ),
          );
          made = draft.ids;
          ({ outside } = draft);
        }
      }
      await tx.query('release savepoint step');
    } catch (error) {
      await tx.query('rollback to savepoint step');
      await tx.query('release savepoint step');
      const known = error instanceof KeteError;
      return trouble(tx, run, 'step_failed', undefined, {
        code: known ? error.code : 'unexpected',
        ...(known && { details: error.details }),
      });
    }
    if (asked) {
      await ask(tx, {
        case: held.id,
        run: run.id,
        kind: 'result',
        person: does.who,
        body: { title: definition.name, purpose: definition.purpose, ...asked },
      });
      return;
    }
    await tx.query(
      `update runs set state = 'done', ended_at = now(), source = $2, made = $3 where id = $1`,
      [run.id, source, made],
    );
    const { result } = definition;
    const link = result.fields.find((f) => f.key === MADE);
    await publish(tx, {
      case: held.id,
      name: result.fact,
      values: { [MADE]: link?.kind === 'link' && link.multiple ? made : made[0]! },
      by: { kind: 'system', id: attribution.id },
      run: run.id,
      outside,
      anew: does.kind === 'change' || does.again,
    });
  }
  /** What this step already made for this record, and is still there. */
  async function madeFor(tx: Scoped, attribution: string, source: string): Promise<string[]> {
    const { rows } = await tx.query<{ made: string[] }>(
      `select made from runs where attribution_id = $1 and source = $2 and state = 'done'
         and exists (select 1 from records r where r.id = any(made) and r.deleted_at is null)
       order by position desc limit 1`,
      [attribution, source],
    );
    return rows[0]?.made ?? [];
  }
  /** Whether what it waited for is still so: the step serves, the record is there and as it should. */
  async function stillHolds(tx: Scoped, run: Run, { wake }: Attribution, now: boolean) {
    if (!now && !(await attributions(tx)).some((a) => a.id === run.attribution && a.enabled))
      return false;
    if (wake.start?.on !== 'record' || !run.woken.some((f) => f.name === RECORD_MOVED)) return true;
    const record = latest(await facts(tx, run.case)).get(RECORD_MOVED)?.values['record'];
    return base
      .matches(tx, { level: 'manage' }, String(record), wake.start.where)
      .catch((error: unknown) => {
        if (error instanceof KeteError) return false;
        throw error;
      });
  }

  return { doing, meets, dueOf, rounds, doIt, stillHolds };
}
