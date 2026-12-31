// What a trial notes instead of doing it, and the base as it would be.
import { randomUUID } from 'node:crypto';
import type { Base, Change, Effect, Op, RecordState, Values } from '@kete/base';
import type { Actor, Scoped } from '@kete/core';
import type { Matters } from './matters.ts';
import { type ActionKind, type Case, json, sorted } from './model.ts';

export type Tried = { id: string; run: string; asks: boolean; at: Date } & (
  | { kind: 'change'; body: { actor: Actor; reason: string; ops: Op[]; effects: Effect[] } }
  | { kind: 'action'; body: { name: string; input: Values } }
  | { kind: 'later'; body: { at: Date; why: string } }
);
type Given = Tried extends infer T
  ? T extends { kind: infer K; body: infer B }
    ? { kind: K; body: B; asks?: boolean }
    : never
  : never;

/** A record as it was before the work that is done again. Null: it was not there yet. */
export interface Were {
  record: string;
  state: RecordState | null;
}

export async function triedIn(tx: Scoped, id: string): Promise<Tried[]> {
  const { rows } = await tx.query<Tried>(
    `select id, run_id as run, kind, asks, body, at from tried
     where case_id = $1 and kind <> 'were' order by position`,
    [id],
  );
  return rows;
}
export async function putAsWere(tx: Scoped, of: { case: string; id: string }, were: Were[]) {
  for (const one of were)
    await tx.query(
      `insert into tried (space_id, case_id, run_id, kind, body) values (kete_space(), $1, $2, 'were', $3)`,
      [of.case, of.id, json(one)],
    );
}
export async function note(tx: Scoped, of: { case: string; id: string }, given: Given) {
  await tx.query(
    `insert into tried (space_id, case_id, run_id, kind, asks, body)
     values (kete_space(), $1, $2, $3, $4, $5)`,
    [of.case, of.id, given.kind, given.asks ?? false, json(given.body)],
  );
}

/** Reads the base as this trial left it. What a person would decide of is not there, as it would not. */
export async function asTried<T>(tx: Scoped, base: Base, id: string, job: () => Promise<T>) {
  const past = (await triedIn(tx, id)).flatMap((t) =>
    t.kind === 'change' && !t.asks ? [t.body] : [],
  );
  const were = await tx.query<{ body: Were }>(
    `select body from tried where case_id = $1 and kind = 'were' order by position`,
    [id],
  );
  return base.asIf(
    tx,
    past,
    job,
    were.rows.map((r) => r.body),
  );
}

/** The base an agent has in a trial: it finds there what was written before it, and changes nothing. */
export function triedBase(base: Base, held: Case, run: string): Base {
  const reads =
    <G extends unknown[], T>(read: (tx: Scoped, ...given: G) => Promise<T>) =>
    (tx: Scoped, ...given: G) =>
      asTried(tx, base, held.id, () => read(tx, ...given));
  return {
    ...base,
    models: reads(base.models),
    get: reads(base.get),
    list: reads(base.list),
    count: reads(base.count),
    summary: reads(base.summary),
    search: reads(base.search),
    async write(tx, access, request) {
      const { ops, effects, asks } = await asTried(tx, base, held.id, () =>
        base.preview(tx, access, request),
      );
      const { actor, via, reason = '' } = request;
      if (effects.length)
        await note(
          tx,
          { case: held.id, id: run },
          { kind: 'change', asks, body: { actor, reason, ops, effects } },
        );
      const state = asks && effects.length ? 'proposed' : 'applied';
      return { id: randomUUID(), state, actor, via, reason, effects, at: new Date() } as Change;
    },
  };
}

/** In a trial nothing leaves. What waits for it goes on, as if it had been accepted and done. */
export async function tryAct(
  tx: Scoped,
  publish: Matters['publish'],
  run: { id: string; case: string },
  kind: ActionKind,
  input: Values,
  asks: boolean,
) {
  const { name } = kind;
  const same = json(sorted(input));
  const before = (await triedIn(tx, run.case)).some(
    (t) => t.kind === 'action' && t.body.name === name && json(sorted(t.body.input)) === same,
  );
  if (before) return { state: 'already' as const };
  await note(tx, run, { kind: 'action', asks, body: { name, input } });
  if (!kind.answers)
    await publish(tx, {
      case: run.case,
      name: `${name}_done`,
      values: input,
      by: { kind: 'system', id: name },
    });
  return { state: asks ? ('asked' as const) : ('going' as const) };
}
