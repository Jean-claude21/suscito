import { isDeepStrictEqual } from 'node:util';
import { type Access, type Base, type Change, ownOnly } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createBets } from './bets.ts';
import { type Counted, type Counting, createCounting, type Figure } from './counting.ts';
import {
  Count,
  type Goal,
  GoalDefinition,
  type Hand,
  type PartOf,
  PARTS,
  Place,
  type Point,
  type Word,
} from './goal.ts';
import { check } from './read.ts';
import { createReviews } from './reviews.ts';
import { type Standing, standing } from './standing.ts';

/** Followed at once in one place. Beyond, nothing is really followed. */
export const MOST = 3;

export interface GoalsOptions {
  base: Base;
}
/** A goal as it stands today. */
export interface Shown extends Goal {
  now: number | null;
  /** What it counts is gone: its last known figure stands. */
  lost: PartOf[];
  lever: number | null;
  guard: { now: number | null; broken: boolean } | null;
  standing: Standing;
}

const GOAL = `id, jsonb_build_object('kind', place_kind, 'id', place_id) as place, definition, hands, paused,
  (select jsonb_build_object('who', w.who, 'how', w.how, 'text', w.text, 'at', w.at)
   from goal_words w where w.goal_id = goals.id order by w.position desc limit 1) as last,
  (select jsonb_build_object('day', p.day::text, 'value', p.value)
   from goal_points p where p.goal_id = goals.id order by p.day desc limit 1) as known`;

export const SaveGoal = z.object({
  id: z.uuid().optional(),
  place: Place,
  definition: GoalDefinition,
  /** One that is paused to make room for it. */
  instead: z.uuid().optional(),
});
/** What each of the three figures counts, or nothing when a hand writes it. */
const countOf = (d: GoalDefinition, part: PartOf): Count | null =>
  part === 'goal' ? d.count : (d[part]?.count ?? null);

export function createGoals({ base }: GoalsOptions) {
  const counting: Counting = createCounting(base);

  async function read(tx: Scoped, where: string, params: unknown[]): Promise<Goal[]> {
    const { rows } = await tx.query<Goal>(
      `select ${GOAL} from goals where ${where} order by created_at, id`,
      params,
    );
    return rows.map((g) => ({
      ...g,
      definition: GoalDefinition.safeParse(g.definition).data ?? g.definition,
      last: g.last && { ...g.last, at: new Date(g.last.at) },
    }));
  }
  const goals = (tx: Scoped) => read(tx, 'true', []);
  async function goal(tx: Scoped, id: string): Promise<Goal> {
    const [found] = await read(tx, 'id = $1', [id]);
    if (!found) throw new KeteError('goal_unknown', 404);
    return found;
  }

  /** As it stands on this day, wherever it is. */
  async function show(tx: Scoped, g: Goal, today: string): Promise<Shown> {
    const lost: PartOf[] = [];
    const figureOf = async (part: PartOf): Promise<number | null> => {
      const count = countOf(g.definition, part);
      if (!count) return g.hands[part]?.value ?? null;
      const found: Figure | null = await counting.figureIf(tx, count, g.definition.start, today);
      if (found) return found.value;
      lost.push(part);
      return part === 'goal' ? (g.known?.value ?? null) : null;
    };
    const now = await figureOf('goal');
    const lever = await figureOf('lever');
    const { guard: g1 } = g.definition;
    const held = g1 && (await figureOf('guard'));
    const guard = g1 && {
      now: held,
      broken:
        g1.bound !== null &&
        held !== null &&
        (g1.side === 'most' ? held > g1.bound : held < g1.bound),
    };
    return {
      ...g,
      now,
      lost,
      lever,
      guard,
      standing: standing(g.definition, now, {
        today,
        paused: g.paused,
        broken: !!guard?.broken,
      }),
    };
  }

  const bets = createBets({ counting, goal, show });
  const reviews = createReviews();

  /** One figure a day. */
  const point = (tx: Scoped, id: string, day: string, value: number) =>
    tx.query(
      `insert into goal_points (goal_id, space_id, day, value) values ($1, kete_space(), $2, $3)
       on conflict (goal_id, day) do update set value = excluded.value`,
      [id, day, value],
    );

  /** A goal is for a larger one, never in a circle. */
  async function leadsUp(tx: Scoped, id: string, serves: string | null) {
    const seen = new Set([id]);
    for (let up = serves; up;) {
      if (seen.has(up)) throw new KeteError('goal_circle', 409);
      seen.add(up);
      up = (await goal(tx, up)).definition.serves;
    }
  }
  /** One change at a time in a place: two could otherwise pass the limit together. */
  const holdPlace = (tx: Scoped, { kind, id }: Place) =>
    tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [`goals:${kind}:${id}`]);
  async function room(tx: Scoped, place: Place, but: string) {
    const all = await read(tx, 'place_kind = $1 and place_id = $2 and not paused and id <> $3', [
      place.kind,
      place.id,
      but,
    ]);
    if (all.length >= MOST)
      throw new KeteError('too_many_goals', 409, { most: MOST, goals: all.map((g) => g.id) });
  }

  async function save(
    tx: Scoped,
    raw: z.input<typeof SaveGoal>,
    today: string,
  ): Promise<{ id: string }> {
    const { id: known, place, definition: d, instead } = check(SaveGoal, raw);
    await holdPlace(tx, place);
    const was = known ? await goal(tx, known) : undefined;
    // Written while its day is still to come. One already begun keeps a day that has gone.
    if (d.by <= today && d.by !== was?.definition.by) throw new KeteError('goal_day_gone', 400);
    if (d.count?.of === 'share' && (d.target > 100 || d.target < 0))
      throw new KeteError('goal_share', 400);
    if (was && (was.place.kind !== place.kind || was.place.id !== place.id))
      throw new KeteError('bad_request');
    const id = known ?? randomUUID();
    await leadsUp(tx, id, d.serves);
    // Refused now rather than read as nothing later.
    for (const part of PARTS) {
      const count = countOf(d, part);
      if (count) await counting.figure(tx, count, d.start, today);
    }
    if (instead) await setPaused(tx, instead, true, place);
    if (!was?.paused) await room(tx, place, id);
    const again = !!was && !isDeepStrictEqual(was.definition.count, d.count);
    // Two measures are never drawn on one line.
    if (again) await tx.query('delete from goal_points where goal_id = $1', [id]);
    const hands = Object.fromEntries(
      PARTS.flatMap((p) => (countOf(d, p) || !was?.hands[p] ? [] : [[p, was.hands[p]]])),
    );
    if (was)
      await tx.query('update goals set definition = $2, hands = $3 where id = $1', [
        id,
        JSON.stringify(d),
        JSON.stringify(hands),
      ]);
    else
      await tx.query(
        `insert into goals (id, space_id, place_kind, place_id, definition)
         values ($1, kete_space(), $2, $3, $4)`,
        [id, place.kind, place.id, JSON.stringify(d)],
      );
    if (d.count) {
      const now = await counting.figure(tx, d.count, d.start, today);
      if (now.value !== null) await point(tx, id, today, now.value);
    }
    return { id };
  }

  async function setPaused(tx: Scoped, id: string, paused: boolean, place?: Place) {
    const was = await goal(tx, id);
    if (place && (was.place.kind !== place.kind || was.place.id !== place.id))
      throw new KeteError('goal_unknown', 404);
    if (!place) await holdPlace(tx, was.place);
    if (!paused && was.paused) await room(tx, was.place, id);
    await tx.query('update goals set paused = $2 where id = $1', [id, paused]);
  }

  /** A person writes a figure that no record tells. */
  async function write(
    tx: Scoped,
    id: string,
    { part, value, by, today }: { part: PartOf; value: number; by: string; today: string },
  ) {
    const g = await goal(tx, id);
    if (countOf(g.definition, part) || (part !== 'goal' && !g.definition[part]))
      throw new KeteError('goal_counted', 409);
    const hand: Hand = { value, by, on: today };
    await tx.query('update goals set hands = hands || $2::jsonb where id = $1', [
      id,
      JSON.stringify({ [part]: hand }),
    ]);
    if (part === 'goal') await point(tx, id, today, value);
  }

  async function say(tx: Scoped, id: string, { who, how, text }: Omit<Word, 'at'>) {
    if (!text.trim() && how !== 'yes') throw new KeteError('say_why', 400);
    await goal(tx, id);
    await tx.query(
      `insert into goal_words (goal_id, space_id, who, how, text) values ($1, kete_space(), $2, $3, $4)`,
      [id, who, how, text.trim().slice(0, 1000)],
    );
  }

  async function remove(tx: Scoped, id: string) {
    await goal(tx, id);
    await tx.query(
      `update goals set definition = jsonb_set(definition, '{serves}', 'null')
       where definition ->> 'serves' = $1`,
      [id],
    );
    await bets.leave(tx, id);
    await tx.query('delete from goals where id = $1', [id]);
  }
  /** A place is gone, and what one wanted there with it. */
  async function clear(tx: Scoped, place: Place) {
    for (const g of await read(tx, 'place_kind = $1 and place_id = $2', [place.kind, place.id]))
      await remove(tx, g.id);
  }

  /** What each stood at on this day: its last known figure until then. */
  async function figuresOn(tx: Scoped, day: string): Promise<Map<string, number>> {
    const { rows } = await tx.query<{ goal: string; value: number }>(
      `select distinct on (goal_id) goal_id as goal, value::float8 as value from goal_points
       where day <= $1 order by goal_id, day desc`,
      [day],
    );
    return new Map(rows.map((r) => [r.goal, r.value]));
  }

  /** The figures of the last days, and all that was said, the first first. */
  async function story(tx: Scoped, id: string): Promise<{ points: Point[]; words: Word[] }> {
    const points = await tx.query<Point>(
      `select day::text as day, value::float8 as value from goal_points where goal_id = $1 order by day`,
      [id],
    );
    const words = await tx.query<Word>(
      'select who, how, text, at from goal_words where goal_id = $1 order by position',
      [id],
    );
    return { points: points.rows, words: words.rows };
  }

  /** The records behind one of its figures; nothing of them when this access does not go there. */
  async function counted(
    tx: Scoped,
    access: Access,
    g: Goal,
    part: PartOf,
    today: string,
  ): Promise<{ figure: Figure | null; records: Omit<Counted, 'figure'> | null }> {
    const count = countOf(g.definition, part);
    if (!count) throw new KeteError('goal_by_hand', 409);
    const { start } = g.definition;
    const figure = await counting.figureIf(tx, count, start, today);
    const records =
      figure &&
      (await counting.records(tx, access, count, start, today).catch((error: unknown) => {
        if (error instanceof KeteError) return null;
        throw error;
      }));
    return { figure, records };
  }

  /**
   * What a count would give, before it is kept. A total is whole for all: only who sees the whole table,
   * and the field added up, may choose what is counted there.
   */
  async function trial(
    tx: Scoped,
    access: Access,
    raw: { count: z.input<typeof Count>; start: string },
    today: string,
  ) {
    const { count, start } = check(z.object({ count: Count, start: z.iso.date() }), raw);
    if (ownOnly(access, count.model)) throw new KeteError('goal_part_seen', 403);
    if (count.field)
      await base.summary(tx, access, {
        model: count.model,
        measure: { of: 'sum', field: count.field },
      });
    const { kept, more } = await counting.records(tx, access, count, start, today);
    return { ...(await counting.figure(tx, count, start, today)), first: kept.slice(0, 5), more };
  }

  /** The models a change of the base touched. */
  const touched = (change: Change) => [
    ...new Set(change.effects.flatMap((e) => (e.on === 'record' ? [e.model] : []))),
  ];
  /** Keeps today's figure of every goal that counts records of these models, when it moved. */
  async function noted(tx: Scoped, models: string[], today: string): Promise<number> {
    const all = await read(
      tx,
      `not paused and definition -> 'count' ->> 'model' = any($1::text[])
       and definition ->> 'start' <= $2 and definition ->> 'by' >= $2`,
      [models, today],
    );
    let moved = 0;
    for (const g of all) {
      const now = await counting.figureIf(tx, g.definition.count!, g.definition.start, today);
      if (!now || now.value === null || now.value === g.known?.value) continue;
      await point(tx, g.id, today, now.value);
      moved++;
    }
    if (await bets.touches(tx, models)) moved++;
    return moved;
  }

  return {
    /** What is tried for a goal. */
    bets,
    /** What is looked at together. */
    reviews,
    goals,
    goal,
    show,
    save,
    setPaused,
    write,
    say,
    remove,
    clear,
    figuresOn,
    story,
    counted,
    trial,
    touched,
    noted,
  };
}
export type Goals = ReturnType<typeof createGoals>;
