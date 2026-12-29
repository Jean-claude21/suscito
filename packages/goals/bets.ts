// What is tried for a goal. The criterion is written before; once begun, nothing of it moves.
import type { Access } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import {
  type Bet,
  BetDefinition,
  type BetState,
  type Closed,
  DECISIONS,
  judge,
  type Judged,
  type PutOff,
  type Reading,
  Seen,
  VERDICTS,
} from './bet.ts';
import type { Counting } from './counting.ts';
import type { Count, Goal } from './goal.ts';
import type { Shown } from './goals.ts';
import { check } from './read.ts';

const BET = `id, goal_id as goal, goal_text as "goalText",
  jsonb_build_object('kind', place_kind, 'id', place_id) as place, state, definition, by, seen, before,
  hands, started::text as started, put, closed, follows`;
/** An agent whose ideas wait is not to bring more. */
const WAITING = 3;

export interface ShownBet extends Bet {
  since: Reading | null;
  /** What it counts is gone. */
  lost: boolean;
  judged: Judged;
}
const Verdict = z.object({
  verdict: z.enum(VERDICTS),
  decision: z.enum(DECISIONS),
  lesson: z.string().trim().min(1).max(500),
});
export type VerdictInput = z.input<typeof Verdict>;

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
/** As many days before it begins as it will last. */
const mirrored = (start: string, review: string) =>
  new Date(at(start) - Math.max(at(review) - at(start), DAY)).toISOString().slice(0, 10);

export function createBets({
  counting,
  goal,
  show,
}: {
  counting: Counting;
  goal(tx: Scoped, id: string): Promise<Goal>;
  show(tx: Scoped, g: Goal, today: string): Promise<Shown>;
}) {
  async function read(tx: Scoped, where: string, params: unknown[]): Promise<Bet[]> {
    const { rows } = await tx.query<Bet>(
      `select ${BET} from bets where ${where} order by created_at desc, id`,
      params,
    );
    return rows;
  }
  const bets = (tx: Scoped, goalId?: string) =>
    goalId ? read(tx, 'goal_id = $1', [goalId]) : read(tx, 'true', []);
  async function bet(tx: Scoped, id: string): Promise<Bet> {
    const [found] = await read(tx, 'id = $1', [id]);
    if (!found) throw new KeteError('bet_unknown', 404);
    return found;
  }
  /** Held until the end: two people never begin or conclude the same one twice. */
  async function held(tx: Scoped, id: string, state: BetState): Promise<Bet> {
    await tx.query('select 1 from bets where id = $1 for update', [id]);
    const found = await bet(tx, id);
    if (found.state !== state) throw new KeteError('bet_moved', 409, { state: found.state });
    return found;
  }

  /** Only the records of these days, when they have one. */
  const between = (count: Count, from: string | null, under: string | null): Count => {
    const { since, ...rest } = count;
    if (!since) return rest;
    return {
      ...rest,
      where: [
        ...rest.where,
        ...(from ? [{ field: since, is: 'from' as const, value: from }] : []),
        ...(under ? [{ field: since, is: 'under' as const, value: under }] : []),
      ],
    };
  };
  const readingOf = async (tx: Scoped, count: Count, today: string): Promise<Reading | null> => {
    const found = await counting.figureIf(tx, count, today, today);
    return found && { value: found.value, cases: count.of === 'share' ? found.of : found.kept };
  };
  /** The same count over as many days before it begins; without a day to go by, as it stands now. */
  const beforeOf = (
    tx: Scoped,
    d: Pick<BetDefinition, 'count' | 'review' | 'from'>,
    today: string,
  ) =>
    d.count
      ? readingOf(tx, between(d.count, mirrored(today, d.review), today), today)
      : Promise.resolve(d.from);

  async function shown(tx: Scoped, b: Bet, today: string): Promise<ShownBet> {
    const { definition: d } = b;
    let since = b.closed?.since ?? null;
    let before = b.before;
    let lost = false;
    if (b.state === 'asked') before = await beforeOf(tx, d, today);
    if (b.state === 'asked' && d.count) lost = !before;
    if (b.state === 'running') {
      since = d.count
        ? await readingOf(tx, between(d.count, b.started, null), today)
        : (b.hands.since ?? null);
      lost = !!d.count && !since;
    }
    return { ...b, before, since, lost, judged: judge(d, before, since, today) };
  }

  /** What makes it a bet: a day to come, and more to reach than there is already. */
  async function sound(tx: Scoped, d: BetDefinition, today: string): Promise<Reading | null> {
    if (d.review <= today) throw new KeteError('bet_day_gone', 400);
    if (d.count?.of === 'share' && (d.need > 100 || d.need < 0))
      throw new KeteError('goal_share', 400);
    // Refused now rather than read as nothing later.
    if (d.count) await counting.figure(tx, between(d.count, today, null), today, today);
    const before = await beforeOf(tx, d, today);
    const was = before?.value ?? null;
    if (was !== null && (d.side === 'least' ? was >= d.need : was <= d.need))
      throw new KeteError('bet_already', 400, { now: was });
    return before;
  }

  const Saved = z.object({
    id: z.uuid().optional(),
    goal: z.uuid(),
    definition: BetDefinition,
    follows: z.uuid().nullable().default(null),
    seen: z.array(Seen).max(8).default([]),
  });
  type SavedInput = z.input<typeof Saved>;

  /** Written by whoever may begin it, or proposed: then it waits. One that waits may be corrected. */
  async function save(
    tx: Scoped,
    raw: SavedInput,
    { by, begin, today }: { by: Actor; begin: boolean; today: string },
  ): Promise<{ id: string }> {
    const { id: known, definition: d, follows, seen, ...given } = check(Saved, raw);
    const g = await goal(tx, given.goal);
    if (g.paused) throw new KeteError('goal_paused', 409);
    const before = await sound(tx, d, today);
    const [state, started, was] = begin
      ? ['running', today, JSON.stringify(before)]
      : ['asked', null, null];
    if (known) {
      const old = await held(tx, known, 'asked');
      if (old.goal !== g.id) throw new KeteError('bad_request');
      await tx.query(
        'update bets set definition = $2, state = $3, started = $4, before = $5 where id = $1',
        [known, JSON.stringify(d), state, started, was],
      );
      return { id: known };
    }
    const { rows } = await tx.query<{ id: string }>(
      `insert into bets (space_id, goal_id, goal_text, place_kind, place_id, definition, by, seen,
         follows, state, started, before)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [
        g.id,
        g.definition.text,
        g.place.kind,
        g.place.id,
        JSON.stringify(d),
        JSON.stringify(by),
        JSON.stringify(seen),
        follows,
        state,
        started,
        was,
      ],
    );
    return { id: rows[0]!.id };
  }

  /** An agent has an idea. Says why not, when it is not to be asked. */
  async function propose(
    tx: Scoped,
    raw: SavedInput,
    { agent, today }: { agent: string; today: string },
  ): Promise<{ id: string } | { no: string }> {
    await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [`bets:${agent}`]);
    const mine = await read(tx, `by ->> 'kind' = 'agent' and by ->> 'id' = $1`, [agent]);
    if (mine.filter((b) => b.state === 'asked').length >= WAITING)
      return { no: 'Enough of your bets wait for a person already. Go on.' };
    const text = raw.definition.text.trim().toLowerCase();
    const same = mine.find((b) => b.definition.text.toLowerCase() === text);
    if (same?.state === 'refused')
      return { no: 'A person already declined this. Do not propose it again.' };
    if (same && same.state !== 'done') return { no: 'This one waits, or is being tried.' };
    return save(tx, raw, { by: { kind: 'agent', id: agent }, begin: false, today });
  }

  async function begin(tx: Scoped, id: string, today: string): Promise<Bet> {
    const b = await held(tx, id, 'asked');
    const before = await sound(tx, b.definition, today);
    await tx.query(`update bets set state = 'running', started = $2, before = $3 where id = $1`, [
      id,
      today,
      JSON.stringify(before),
    ]);
    return b;
  }
  async function refuse(tx: Scoped, id: string): Promise<Bet> {
    const b = await held(tx, id, 'asked');
    await tx.query(`update bets set state = 'refused' where id = $1`, [id]);
    return b;
  }

  const Hands = z.object({
    did: z.number().int().min(0).max(1_000_000).optional(),
    since: z.object({ value: z.number().finite(), cases: z.number().int().min(0) }).optional(),
  });
  /** What no record tells: how many times it was done, and what came of it. */
  async function write(tx: Scoped, id: string, raw: z.input<typeof Hands>) {
    const given = check(Hands, raw);
    const { definition: d } = await held(tx, id, 'running');
    if ((given.did !== undefined && !d.did) || (given.since && d.count))
      throw new KeteError('goal_counted', 409);
    await tx.query('update bets set hands = hands || $2::jsonb where id = $1', [
      id,
      JSON.stringify(given),
    ]);
  }

  /** The day of the verdict moves; nothing else does. */
  async function putOff(
    tx: Scoped,
    id: string,
    { to, why, by, today }: { to: string; why: string; by: string; today: string },
  ) {
    const b = await held(tx, id, 'running');
    if (!why.trim()) throw new KeteError('say_why', 400);
    if (to <= today || to <= b.definition.review) throw new KeteError('bet_day_gone', 400);
    const put: PutOff = {
      from: b.definition.review,
      to,
      by,
      on: today,
      why: why.trim().slice(0, 500),
    };
    await tx.query(
      `update bets set definition = jsonb_set(definition, '{review}', to_jsonb($2::text)),
         put = put || $3::jsonb where id = $1`,
      [id, to, JSON.stringify([put])],
    );
  }

  /** What one concludes. The figures of that day are kept with it. */
  async function close(
    tx: Scoped,
    id: string,
    raw: VerdictInput,
    { by, today }: { by: string; today: string },
  ): Promise<Bet> {
    const { verdict, decision, lesson } = check(Verdict, raw);
    const b = await held(tx, id, 'running');
    const now = await shown(tx, b, today);
    if (!now.judged.allowed.includes(verdict))
      throw new KeteError('bet_verdict', 409, { few: now.judged.few });
    if (decision === 'keep' && verdict !== 'yes') throw new KeteError('bet_keep', 409);
    const g = await show(tx, await goal(tx, b.goal!), today);
    const { target, unit } = g.definition;
    const closed: Closed = {
      verdict,
      decision,
      lesson,
      by,
      on: today,
      since: now.since ?? { value: null, cases: 0 },
      goal: { now: g.now, target, unit, broken: !!g.guard?.broken },
    };
    await tx.query(`update bets set state = 'done', closed = $2 where id = $1`, [
      id,
      JSON.stringify(closed),
    ]);
    return { ...b, state: 'done', closed };
  }

  /** Its goal goes: what is under way goes with it, what was learned stays. */
  const leave = (tx: Scoped, goalId: string) =>
    tx.query(`delete from bets where goal_id = $1 and state <> 'done'`, [goalId]);

  /** Whether one that is being tried counts records of these models. */
  async function touches(tx: Scoped, models: string[]): Promise<boolean> {
    const { rowCount } = await tx.query(
      `select 1 from bets where state = 'running'
         and definition -> 'count' ->> 'model' = any($1::text[]) limit 1`,
      [models],
    );
    return !!rowCount;
  }

  /** The first records one would count, as far as this access sees them. */
  const trial = (tx: Scoped, access: Access, count: Count, today: string) =>
    counting.records(tx, access, count, today, today);

  return {
    bets,
    bet,
    shown,
    save,
    propose,
    begin,
    refuse,
    write,
    putOff,
    close,
    leave,
    touches,
    trial,
    beforeOf,
  };
}
export type Bets = ReturnType<typeof createBets>;
